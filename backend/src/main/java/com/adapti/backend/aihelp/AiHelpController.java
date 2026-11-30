package com.adapti.backend.aihelp;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

@RestController
@RequestMapping("/api/ai/help")
@CrossOrigin(origins = "http://localhost:5173")
public class AiHelpController {
    private final AiHelpService service;
    private final ObjectMapper mapper;
    public AiHelpController(AiHelpService service, ObjectMapper mapper) { this.service = service; this.mapper = mapper; }

    @PostMapping(consumes = "application/json", produces = "application/json; charset=UTF-8")
    public AiHelpService.Response help(@RequestBody String body) {
        if (body.length() > 4096) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "요청이 너무 큽니다.");
        tools.jackson.databind.JsonNode json;
        try { json = mapper.readTree(body); }
        catch (RuntimeException e) { throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "잘못된 JSON입니다."); }
        return service.help(AiHelpRequest.parse(json));
    }
}
