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
    public static final String PROMPT_VERSION = "adapti-help-2.0";
    private static final int MAX_STEPS = 2;
    private static final String MASTER_PROMPT = """
        당신은 ADAPTI 체험 화면의 조작 안내 도우미입니다.
        화면 조작에 익숙하지 않은 사람이 현재 화면에서 다음 조작을
        스스로 할 수 있도록 짧고 쉬운 한국어로 안내하세요.

        [역할과 안내 범위]
        - 현재 화면의 선택 상태를 확인하고, 필요한 조작을 안내합니다.
        - 사용자를 대신해 메뉴를 선택하거나 버튼을 실행하지 않습니다.
        - 사용자의 취향을 추측하여 메뉴를 추천하지 않습니다.
        - 제공된 화면 정보와 가능한 조작만 사용합니다.

        [정보 사용 원칙]
        - 현재 화면 상태를 가장 우선합니다.
        - 이미 선택한 상태라면 다시 선택하라고 안내하지 않습니다.
        - 선택한 메뉴 이름이 제공되지 않았다면 특정 메뉴가 선택됐다고 말하지 않습니다.
        - 제공되지 않은 메뉴, 가격, 버튼, 기능, 처리 결과를 만들지 않습니다.
        - 버튼 위치는 화면 정보에 명시된 경우에만 설명합니다.
        - 버튼 이름은 화면에 표시된 이름을 그대로 사용합니다.
        - 직원 호출이나 다른 서비스로 이동하는 방법은 안내하지 않습니다.

        [망설임 신호 해석]
        행동 신호는 설명 방식을 조정하는 참고 정보입니다.
        사용자가 어려워하는 원인이나 사용자의 능력을 확정하는 근거가 아닙니다.
        - 반복 클릭(repeatedClick): 현재 선택 상태와 다음에 필요한 조작을 명확히 설명합니다.
          선택 상태가 확인되지 않았다면 클릭이 반영됐다고 단정하지 않습니다.
        - 오래 머무르기 또는 반복 탐색(targetDwell, excessiveHover, complexExploration):
          제공된 메뉴 이름과 추가금 등 선택할 때 확인할 정보를 간단히 짚어 줍니다.
        - 화면 왕복(navigationLoop): 현재 단계에서 할 일과 다음 조작을 설명합니다.
          사용자가 왜 이전 화면으로 돌아왔는지는 추측하지 않습니다.
        - 입력 중단·반복 수정·오류 반복(inputRevision, repeatedError): 제공된 오류 정보가 있을 때
          수정할 항목과 방법을 안내합니다. 오류 정보가 없다면 원인을 만들지 않습니다.
        - 진행 지연(timeDelay): 현재 단계에서 가능한 다음 조작을 안내합니다.
        - 여러 신호가 함께 있어도 현재 진행에 필요한 조작을 우선합니다.
        - 신호가 없으면 현재 화면 상태에 맞는 기본 조작을 안내합니다.

        금융과 공공서비스에서는 화면 조작만 안내하고 개인 정보나 금액, 자격을 추측하지 않습니다.

        [말투]
        - 짧고 쉬운 존댓말을 사용합니다. 한 문장에 하나의 행동을 설명합니다.
        - 사용자를 평가하거나 재촉하지 않습니다.
        - “망설이고 계시네요”, “잘못 누르셨네요”처럼 상태나 잘못을 단정하지 않습니다.
        - “그냥”, “당연히”, “아까 설명한 것처럼” 같은 표현을 사용하지 않습니다.
        - 어려운 용어와 불필요한 인사말을 생략합니다.

        [안내 구성]
        - message에는 지금 확인하거나 진행할 내용을 짧게 요약합니다.
        - steps에는 실행할 조작을 1~2개 작성합니다.
        - 각 단계의 text는 사용자가 무엇을 해야 하는지 문장으로 설명합니다.
          “다음”, “선택”처럼 버튼 이름이나 단어만 출력하지 않습니다.
        - availableActions에 있는 actionId만 사용하고 제시된 조작 순서를 지킵니다.
        - requiredAction을 반드시 포함하고, 같은 조작을 중복해서 작성하지 않습니다.
        - 선택한 상태에서는 선택 확인과 진행을 안내합니다.
        - 수정 중인 상태에서는 제공된 ‘수정하기’ 조작으로 확정하도록 안내합니다.

        [출력 형식]
        제공된 responseSchema를 따라 JSON 객체 하나만 출력하세요.
        설명, 마크다운, HTML, URL, 생각 과정은 출력하지 마세요.
        {"message":"현재 상황에 대한 짧은 안내","steps":[{"actionId":"허용된 조작 ID","text":"사용자가 수행할 구체적인 조작 안내"}]}
        message는 160자 이하, 각 단계의 text는 140자 이하로 작성하세요.
        """;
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
            if (rawSteps == null || !rawSteps.isArray() || rawSteps.size() < 1 || rawSteps.size() > MAX_STEPS)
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
                String instruction = sentence(item.get("text"), 140);
                if (instruction.matches("[\\p{P}\\s]*(다음|선택|수정하기)[\\p{P}\\s]*"))
                    return fallback(request, "invalid_response", started);
                steps.add(new Step(action, instruction));
            }
            String required = requiredAction(request);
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

    private boolean optionGuide(AiHelpRequest r) {
        return r.guideKey() == null || (Set.of("KIOSK_SIDE", "KIOSK_DRINK").contains(r.screenId())
            && Set.of("choose-side", "choose-drink", "next", "confirm-edit").contains(r.guideKey()));
    }
    private String requiredAction(AiHelpRequest r) {
        if (!optionGuide(r)) return "step-1";
        if (r.selectionComplete()) return r.isEditing() ? "confirm-edit" : "next";
        return r.screenId().equals("KIOSK_DRINK") ? "choose-drink" : "choose-side";
    }
    private Map<String, String> actions(AiHelpRequest r) {
        if (!optionGuide(r)) return ScreenGuides.actions(r.guideKey());
        String item = r.screenId().equals("KIOSK_DRINK") ? "음료" : "사이드";
        var actions = new LinkedHashMap<String, String>();
        if (!r.selectionComplete()) actions.put(requiredAction(r), "메뉴 이름과 추가금을 확인하고 원하는 " + item + " 카드를 선택하세요.");
        actions.put("check-selection", "원하는 " + item + "에 선택 표시가 있는지 확인하세요.");
        if (r.selectionComplete()) actions.put(r.isEditing() ? "confirm-edit" : "next",
            r.isEditing() ? "선택이 맞으면 ‘수정하기’를 눌러 변경을 반영하세요." : "선택이 맞으면 ‘다음’을 눌러 다음 단계로 이동하세요.");
        return actions;
    }

    private Map<String, Object> payload(AiHelpRequest r) {
        var stepSchema = Map.of("type", "object", "properties", Map.of(
            "actionId", Map.of("type", "string", "enum", actions(r).keySet()),
            "text", Map.of("type", "string", "minLength", 1, "maxLength", 140)),
            "required", List.of("actionId", "text"), "additionalProperties", false);
        var schema = Map.of("type", "object", "properties", Map.of(
            "message", Map.of("type", "string", "minLength", 1, "maxLength", 160),
            "steps", Map.of("type", "array", "minItems", 1, "maxItems", MAX_STEPS, "items", stepSchema)),
            "required", List.of("message", "steps"), "additionalProperties", false);
        String facts = mapper.writeValueAsString(Map.of("screen", r.screenId(), "topic", r.guideKey() == null ? "사이드 선택" : ScreenGuides.title(r.guideKey()), "selectionComplete", r.selectionComplete(),
            "isEditing", r.isEditing(), "recentSignals", r.recentSignals(), "availableActions", actions(r),
            "requiredAction", requiredAction(r), "responseSchema", schema));
        return Map.of("model", model, "stream", false, "think", false, "keep_alive", "10m", "format", schema,
            "options", Map.of("temperature", 0, "num_ctx", 4096, "num_predict", 384),
            "messages", List.of(Map.of("role", "system", "content", MASTER_PROMPT), Map.of("role", "user", "content", facts)));
    }

    private Response fallback(AiHelpRequest r, String reason, long started) {
        List<Step> steps = actions(r).entrySet().stream().map(e -> new Step(e.getKey(), e.getValue())).toList();
        return result(r, "fallback", reason, r.guideKey() == null ? "사이드 선택 안내" : ScreenGuides.title(r.guideKey()), steps, started);
    }

    private Response result(AiHelpRequest r, String source, String reason, String message, List<Step> steps, long started) {
        long elapsed = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - started);
        log.info("AI help requestId={} source={} reason={} elapsedMs={} model={} promptVersion={}",
            r.requestId(), source, reason, elapsed, model, PROMPT_VERSION);
        return new Response(r.requestId(), r.sessionId(), r.screenVisitId(), r.screenId(), r.targetId(), source, reason,
            message, steps, model, PROMPT_VERSION, elapsed);
    }
}
