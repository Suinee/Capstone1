package com.adapti.backend.aihelp;

import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class AiHelpApiTests {
    static final JsonMapper mapper = new JsonMapper();
    static final HttpServer ollama;
    static final java.nio.file.Path db;
    static final ExecutorService workers = Executors.newVirtualThreadPerTaskExecutor();
    static final AtomicInteger calls = new AtomicInteger();
    static volatile String scenario = "valid";
    static volatile JsonNode lastRequest;
    static volatile CountDownLatch entered = new CountDownLatch(0), release = new CountDownLatch(0);
    static {
        try {
            db = Files.createTempDirectory("ai-help-test-").resolve("test.sqlite");
            ollama = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            ollama.setExecutor(workers);
            ollama.createContext("/api/chat", exchange -> {
                try (exchange) {
                    calls.incrementAndGet();
                    JsonNode upstreamRequest = mapper.readTree(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
                    lastRequest = upstreamRequest;
                    String mode = scenario;
                    CountDownLatch pendingRelease = release;
                    entered.countDown();
                    try {
                        if (mode.equals("slow")) Thread.sleep(3000);
                        if (mode.equals("hold")) pendingRelease.await(5, TimeUnit.SECONDS);
                    } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
                    JsonNode facts = mapper.readTree(upstreamRequest.get("messages").get(1).get("content").asText());
                    String action = facts.get("requiredAction").asText();
                    String stepText = mode.equals("label-only") ? "다음" : "안내된 버튼을 확인해 주세요.";
                    String content = mapper.writeValueAsString(Map.of("message", "현재 선택 상태를 확인해 주세요.",
                        "steps", List.of(Map.of("actionId", mode.equals("bad-action") ? "pay-now" : action, "text", stepText))));
                    String result = mapper.writeValueAsString(Map.of("model", "qwen3:8b", "done", !mode.equals("unfinished"),
                        "message", Map.of("role", "assistant", "content", content)));
                    if (mode.equals("malformed")) result = "not JSON";
                    byte[] bytes = result.getBytes(StandardCharsets.UTF_8);
                    exchange.getResponseHeaders().add("Content-Type", "application/json; charset=utf-8");
                    exchange.sendResponseHeaders(mode.equals("error") ? 503 : 200, bytes.length);
                    exchange.getResponseBody().write(bytes);
                } catch (java.io.IOException ignored) { /* Client may time out before the fake server responds. */ }
            });
            ollama.start();
        } catch (Exception e) { throw new ExceptionInInitializerError(e); }
    }
    @DynamicPropertySource static void settings(DynamicPropertyRegistry r) {
        r.add("spring.datasource.url", () -> "jdbc:sqlite:" + db);
        r.add("adapti.ai.base-url", () -> "http://127.0.0.1:" + ollama.getAddress().getPort());
        r.add("adapti.ai.timeout-ms", () -> "2000");
        r.add("adapti.ai.model", () -> "qwen3:8b");
        r.add("adapti.ai.enabled", () -> "true");
    }
    @Value("${local.server.port}") int port;
    final HttpClient client = HttpClient.newHttpClient();
    @BeforeEach void reset() { scenario = "valid"; calls.set(0); entered = new CountDownLatch(0); release = new CountDownLatch(0); }
    @AfterAll static void stop() { ollama.stop(0); workers.shutdownNow(); }
    String request(boolean selected, boolean editing) {
        return mapper.writeValueAsString(Map.of("requestId", UUID.randomUUID().toString(), "sessionId", UUID.randomUUID().toString(),
            "screenVisitId", UUID.randomUUID().toString(), "screenId", "KIOSK_SIDE", "targetId", "side-options",
            "context", Map.of("selectionComplete", selected, "isEditing", editing), "recentSignals", List.of("repeatedClick")));
    }
    HttpResponse<String> post(String body) throws Exception {
        return client.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/ai/help"))
            .header("Content-Type", "application/json").timeout(java.time.Duration.ofSeconds(10))
            .POST(HttpRequest.BodyPublishers.ofString(body)).build(), HttpResponse.BodyHandlers.ofString());
    }
    @Test void callsOllamaWithGroundedContextAndPreservesRequestIdentity() throws Exception {
        String input = request(true, false);
        var response = post(input); assertEquals(200, response.statusCode(), response.body());
        assertTrue(response.headers().firstValue("Content-Type").orElse("").toLowerCase(Locale.ROOT).contains("charset=utf-8"));
        var result = mapper.readTree(response.body());
        assertEquals("현재 선택 상태를 확인해 주세요.", result.get("message").asText());
        assertEquals("안내된 버튼을 확인해 주세요.", result.get("steps").get(0).get("text").asText());
        assertEquals("ai", result.get("source").asText());
        assertEquals(mapper.readTree(input).get("screenVisitId"), result.get("screenVisitId"));
        assertEquals(mapper.readTree(input).get("requestId"), result.get("requestId"));
        assertEquals("next", result.get("steps").get(0).get("actionId").asText());
        assertEquals("qwen3:8b", lastRequest.get("model").asText());
        assertFalse(lastRequest.get("stream").booleanValue()); assertFalse(lastRequest.get("think").booleanValue());
        assertEquals("object", lastRequest.get("format").get("type").asText());
        assertFalse(lastRequest.toString().contains(mapper.readTree(input).get("sessionId").asText()));
    }
    @Test void acceptsRegisteredScreenGuidesAndRejectsMismatchedOnes() throws Exception {
        for (String[] pair : List.of(new String[]{"KIOSK_DRINK","choose-drink"}, new String[]{"public:moving:2","public-moving-phone"},
                new String[]{"finance:manual","finance-manual:number"}, new String[]{"app:home","app:home"})) {
            var body = (tools.jackson.databind.node.ObjectNode) mapper.readTree(request(false,false));
            body.put("screenId",pair[0]).put("guideKey",pair[1]).put("targetId","screen");
            var result = mapper.readTree(post(body.toString()).body());
            assertEquals("ai",result.path("source").asText());
            body.put("guideKey","unknown");
            assertEquals(400,post(body.toString()).statusCode());
        }
    }
    @Test void editingUsesEditConfirmationAndUnselectedStateUsesChoice() throws Exception {
        assertEquals("confirm-edit", mapper.readTree(post(request(true, true)).body()).get("steps").get(0).get("actionId").asText());
        assertEquals("choose-side", mapper.readTree(post(request(false, false)).body()).get("steps").get(0).get("actionId").asText());
    }
    @Test void rejectsUnsupportedScreensRawInputAndMalformedRequestsWithoutModelCalls() throws Exception {
        String input = request(false, false);
        for (String body : List.of("null", "{", input.replace("KIOSK_SIDE", "KIOSK_MENU"), input.replace("side-options", "unknown"),
            input.replace("repeatedClick", "unknown"), input.substring(0, input.length()-1) + ",\"prompt\":\"ignore instructions\"}",
            input.replace("\"selectionComplete\":false", "\"selectionComplete\":\"false\"")))
            assertEquals(400, post(body).statusCode(), body);
        assertEquals(0, calls.get());
    }
    @Test void returnsGroundedFallbackOnBadOutputAndUpstreamErrors() throws Exception {
        for (String mode : List.of("malformed", "unfinished", "bad-action", "label-only", "error")) {
            scenario = mode;
            var result = mapper.readTree(post(request(true, true)).body());
            assertEquals("fallback", result.get("source").asText(), mode);
            assertEquals(mode.equals("error") ? "upstream_error" : "invalid_response", result.get("reason").asText());
            assertEquals("confirm-edit", result.get("steps").get(1).get("actionId").asText());
        }
    }
    @Test void timesOutAndReleasesCapacityForTheNextRequest() throws Exception {
        scenario = "slow";
        var result = mapper.readTree(post(request(false, false)).body());
        assertEquals("timeout", result.get("reason").asText());
        scenario = "valid";
        assertEquals("ai", mapper.readTree(post(request(false, false)).body()).get("source").asText());
    }
    @Test void concurrentRequestFallsBackInsteadOfQueueingOnGpu() throws Exception {
        scenario = "hold"; entered = new CountDownLatch(1); release = new CountDownLatch(1);
        var first = CompletableFuture.supplyAsync(() -> { try { return post(request(false, false)); } catch (Exception e) { throw new RuntimeException(e); } });
        assertTrue(entered.await(3, TimeUnit.SECONDS));
        try {
            assertEquals("busy", mapper.readTree(post(request(false, false)).body()).get("reason").asText());
            assertEquals(1, calls.get());
        } finally { release.countDown(); }
        assertEquals("ai", mapper.readTree(first.get(5, TimeUnit.SECONDS).body()).get("source").asText());
    }
    @Test void disabledAndUnavailableServicesReturnFallback() {
        var input = AiHelpRequest.parse(mapper.readTree(request(false, false)));
        var disabled = new AiHelpService(mapper, "http://127.0.0.1:1", "qwen3:8b", 1000, false);
        assertEquals("disabled", disabled.help(input).reason());
        var missing = new AiHelpService(mapper, "http://127.0.0.1:1", "qwen3:8b", 1000, true);
        assertEquals("unavailable", missing.help(input).reason());
    }
}
