package com.adapti.backend.aihelp;

import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;

public record AiHelpRequest(String requestId, String sessionId, String screenVisitId,
        String screenId, String targetId, String guideKey, boolean selectionComplete, boolean isEditing,
        List<String> recentSignals) {
    private static final Set<String> SIGNALS = Set.of("timeDelay", "excessiveHover", "targetDwell",
        "complexExploration", "repeatedClick", "inputRevision", "repeatedError", "navigationLoop");

    public static AiHelpRequest parse(JsonNode body) {
        fields(body, Set.of("requestId", "sessionId", "screenVisitId", "screenId", "targetId", "context", "recentSignals", "guideKey"));
        String request = uuid(body, "requestId"), session = uuid(body, "sessionId"), visit = uuid(body, "screenVisitId");
        String screen = text(body, "screenId");
        String target = text(body, "targetId");
        boolean legacySide = screen.equals("KIOSK_SIDE") && target.matches("side-options|side-next|KIOSK_SIDE-[0-9]{1,12}");
        String guideKey = body.has("guideKey") ? text(body, "guideKey") : null;
        if (guideKey == null ? !legacySide : !ScreenGuides.supports(screen, guideKey))
            throw bad("지원하지 않는 화면 또는 도움 항목입니다.");
        if (!target.matches("[가-힣a-zA-Z0-9_ :.-]{1,128}")) throw bad("잘못된 도움 대상입니다.");
        JsonNode context = body.get("context");
        fields(context, Set.of("selectionComplete", "isEditing"));
        for (String key : List.of("selectionComplete", "isEditing"))
            if (context.get(key) == null || !context.get(key).isBoolean()) throw bad(key + "는 boolean이어야 합니다.");
        var signals = new java.util.ArrayList<String>();
        JsonNode input = body.get("recentSignals");
        if (input != null) {
            if (!input.isArray() || input.size() > 8) throw bad("recentSignals는 최대 8개입니다.");
            for (JsonNode signal : input) {
                if (!signal.isTextual() || !SIGNALS.contains(signal.asText())) throw bad("잘못된 판단 신호입니다.");
                if (!signals.contains(signal.asText())) signals.add(signal.asText());
            }
        }
        return new AiHelpRequest(request, session, visit, screen, target, guideKey,
            context.get("selectionComplete").booleanValue(), context.get("isEditing").booleanValue(), List.copyOf(signals));
    }

    private static void fields(JsonNode node, Set<String> allowed) {
        if (node == null || !node.isObject()) throw bad("요청과 context는 객체여야 합니다.");
        for (String name : node.propertyNames()) if (!allowed.contains(name)) throw bad("허용하지 않는 필드: " + name);
    }
    private static String text(JsonNode node, String name) {
        var value = node.get(name);
        if (value == null || !value.isTextual() || value.asText().isBlank() || value.asText().length() > 128)
            throw bad(name + " 값이 올바르지 않습니다.");
        return value.asText();
    }
    private static String uuid(JsonNode node, String name) {
        String value = text(node, name);
        try { if (!UUID.fromString(value).toString().equals(value)) throw new IllegalArgumentException(); }
        catch (IllegalArgumentException e) { throw bad(name + "는 소문자 UUID여야 합니다."); }
        return value;
    }
    private static ResponseStatusException bad(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
