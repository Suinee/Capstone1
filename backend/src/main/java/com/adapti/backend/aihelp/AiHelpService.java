package com.adapti.backend.aihelp;

import java.io.IOException;
import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Service
public class AiHelpService {
    public static final String PROMPT_VERSION = "kiosk-side-1.0";
    private static final Logger log = LoggerFactory.getLogger(AiHelpService.class);
    private final ObjectMapper mapper;
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2))
        .followRedirects(HttpClient.Redirect.NEVER).build();
    private final Semaphore slot = new Semaphore(1);
    private final URI endpoint;
    private final String model;
    private final Duration timeout;
    private final boolean enabled;

    public AiHelpService(ObjectMapper mapper,
            @Value("${adapti.ai.base-url}") String baseUrl,
            @Value("${adapti.ai.model}") String model,
            @Value("${adapti.ai.timeout-ms}") long timeoutMs,
            @Value("${adapti.ai.enabled}") boolean enabled) {
        this.mapper = mapper;
        this.endpoint = URI.create(baseUrl.replaceAll("/+$", "") + "/api/chat");
        if (!Set.of("http", "https").contains(endpoint.getScheme()) || endpoint.getHost() == null ||
            endpoint.getUserInfo() != null || endpoint.getQuery() != null || endpoint.getFragment() != null)
            throw new IllegalArgumentException("Invalid AI base URL");
        if (timeoutMs < 100 || timeoutMs > 120000 || model.isBlank() || model.length() > 128)
            throw new IllegalArgumentException("Invalid AI timeout or model");
        this.model = model; this.timeout = Duration.ofMillis(timeoutMs); this.enabled = enabled;
    }

    public record Step(String actionId, String text) {}
    public record Response(String requestId, String sessionId, String screenVisitId, String screenId,
        String targetId, String source, String reason, String message, List<Step> steps,
        String model, String promptVersion, long elapsedMs) {}

    public Response help(AiHelpRequest request) {
        long started = System.nanoTime();
        if (!enabled) return fallback(request, "disabled", started);
        if (!slot.tryAcquire()) return fallback(request, "busy", started);
        try {
            var httpRequest = HttpRequest.newBuilder(endpoint).timeout(timeout)
                .header("Content-Type", "application/json; charset=utf-8")
                .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(payload(request)))).build();
            var response = client.send(httpRequest, HttpResponse.BodyHandlers.ofString(java.nio.charset.StandardCharsets.UTF_8));
            if (response.statusCode() != 200) return fallback(request, "upstream_error", started);
            if (response.body().length() > 65536) return fallback(request, "invalid_response", started);
            JsonNode envelope = mapper.readTree(response.body());
            if (!envelope.path("done").asBoolean(false) || !model.equals(envelope.path("model").asText()) ||
                !"assistant".equals(envelope.path("message").path("role").asText()))
                return fallback(request, "invalid_response", started);
            JsonNode content = mapper.readTree(envelope.path("message").path("content").asText());
            if (content == null || !content.isObject() || !content.propertyNames().equals(Set.of("message", "steps")))
                return fallback(request, "invalid_response", started);
            String message = sentence(content.get("message"), 160);
            JsonNode rawSteps = content.get("steps");
            if (rawSteps == null || !rawSteps.isArray() || rawSteps.size() < 1 || rawSteps.size() > 3)
                return fallback(request, "invalid_response", started);
            Map<String, String> available = actions(request);
            var steps = new ArrayList<Step>();
            var seen = new HashSet<String>();
            var order = new ArrayList<>(available.keySet());
            int previousIndex = -1;
            for (JsonNode item : rawSteps) {
                String action = item.path("actionId").asText();
                int index = order.indexOf(action);
                if (index <= previousIndex || !seen.add(action) || !item.isObject() ||
                    !item.propertyNames().equals(Set.of("actionId", "text"))) return fallback(request, "invalid_response", started);
                previousIndex = index;
                steps.add(new Step(action, sentence(item.get("text"), 140)));
            }
            String required = request.selectionComplete() ? (request.isEditing() ? "confirm-edit" : "next") : "choose-side";
            if (!seen.contains(required)) return fallback(request, "invalid_response", started);
            return result(request, "ai", null, message, List.copyOf(steps), started);
        } catch (HttpTimeoutException e) {
            return fallback(request, "timeout", started);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return fallback(request, "interrupted", started);
        } catch (IOException e) {
            return fallback(request, "unavailable", started);
        } catch (RuntimeException e) {
            return fallback(request, "invalid_response", started);
        } finally { slot.release(); }
    }

    private String sentence(JsonNode node, int max) {
        if (node == null || !node.isTextual()) throw new IllegalArgumentException("Missing text");
        String text = node.asText().strip();
        if (text.isEmpty() || text.length() > max || !text.matches("(?s).*[가-힣].*") ||
            text.contains("<") || text.contains(">") || text.matches("(?s).*https?://.*"))
            throw new IllegalArgumentException("Invalid help text");
        return text;
    }

    private Map<String, String> actions(AiHelpRequest r) {
        var actions = new LinkedHashMap<String, String>();
        if (!r.selectionComplete()) actions.put("choose-side", "메뉴 이름과 추가금을 확인하고 원하는 사이드 카드를 선택하세요.");
        actions.put("check-selection", "원하는 사이드에 선택 표시가 있는지 확인하세요.");
        if (r.selectionComplete()) actions.put(r.isEditing() ? "confirm-edit" : "next",
            r.isEditing() ? "선택이 맞으면 ‘수정하기’를 눌러 변경을 반영하세요." : "선택이 맞으면 ‘다음’을 눌러 음료 선택으로 이동하세요.");
        return actions;
    }

    private Map<String, Object> payload(AiHelpRequest r) {
        var stepSchema = Map.of("type", "object", "properties", Map.of(
            "actionId", Map.of("type", "string", "enum", actions(r).keySet()),
            "text", Map.of("type", "string", "minLength", 1, "maxLength", 140)),
            "required", List.of("actionId", "text"), "additionalProperties", false);
        var schema = Map.of("type", "object", "properties", Map.of(
            "message", Map.of("type", "string", "minLength", 1, "maxLength", 160),
            "steps", Map.of("type", "array", "minItems", 1, "maxItems", actions(r).size(), "items", stepSchema)),
            "required", List.of("message", "steps"), "additionalProperties", false);
        String system = """
            당신은 ADAPTI 키오스크의 조작 안내 도우미입니다. 현재 화면은 사이드 선택 화면입니다.
            사용자의 어려움은 행동 신호로 추정한 것이므로 원인이나 능력을 단정하지 마세요.
            제공된 현재 상태와 가능한 조작만 근거로, 짧고 쉬운 한국어 안내를 만드세요.
            메뉴를 대신 추천하거나 선택하지 마세요. 화면에 없는 버튼, 직원 호출, 실제 결제 기능을 만들지 마세요.
            이미 선택했다면 다시 선택하라고 하지 말고 선택 확인과 진행을 안내하세요.
            수정 중에는 ‘다음’ 대신 ‘수정하기’로 변경을 확정합니다.
            HTML, URL, 생각 과정, 마크다운 없이 주어진 JSON 형식만 출력하세요.
            steps는 가능한 조작의 actionId를 사용해 중복 없이 1~3개 작성하세요.
            """;
        String facts = mapper.writeValueAsString(Map.of("screen", "사이드 선택", "selectionComplete", r.selectionComplete(),
            "isEditing", r.isEditing(), "recentSignals", r.recentSignals(), "availableActions", actions(r),
            "requiredAction", r.selectionComplete() ? (r.isEditing() ? "confirm-edit" : "next") : "choose-side", "responseSchema", schema));
        return Map.of("model", model, "stream", false, "think", false, "keep_alive", "10m", "format", schema,
            "options", Map.of("temperature", 0, "num_ctx", 4096, "num_predict", 384),
            "messages", List.of(Map.of("role", "system", "content", system), Map.of("role", "user", "content", facts)));
    }

    private Response fallback(AiHelpRequest r, String reason, long started) {
        List<Step> steps = actions(r).entrySet().stream().map(e -> new Step(e.getKey(), e.getValue())).toList();
        return result(r, "fallback", reason, r.selectionComplete() ? "선택한 사이드를 확인한 뒤 진행해 주세요." : "원하는 사이드를 선택해 주세요.", steps, started);
    }

    private Response result(AiHelpRequest r, String source, String reason, String message, List<Step> steps, long started) {
        long elapsed = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started);
        log.info("AI help requestId={} source={} reason={} elapsedMs={} model={} promptVersion={}",
            r.requestId(), source, reason, elapsed, model, PROMPT_VERSION);
        return new Response(r.requestId(), r.sessionId(), r.screenVisitId(), r.screenId(), r.targetId(), source, reason,
            message, steps, model, PROMPT_VERSION, elapsed);
    }
}
