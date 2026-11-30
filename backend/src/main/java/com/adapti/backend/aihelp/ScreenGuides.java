package com.adapti.backend.aihelp;

import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

final class ScreenGuides {
    private static final JsonNode catalog = load();

    private static JsonNode load() {
        try (var stream = new ClassPathResource("ai-help-guides.json").getInputStream()) {
            return new JsonMapper().readTree(stream);
        } catch (IOException e) {
            throw new ExceptionInInitializerError(e);
        }
    }

    static boolean supports(String screen, String key) {
        for (JsonNode allowed : catalog.path("screens").path(screen)) {
            if (key.equals(allowed.asText())) return true;
        }
        return false;
    }

    static String title(String key) {
        return catalog.path("guides").path(key).path("title").asText();
    }

    static Map<String, String> actions(String key) {
        Map<String, String> actions = new LinkedHashMap<>();
        for (JsonNode step : catalog.path("guides").path(key).path("steps")) {
            actions.put("step-" + (actions.size() + 1), step.asText());
        }
        return actions;
    }
}
