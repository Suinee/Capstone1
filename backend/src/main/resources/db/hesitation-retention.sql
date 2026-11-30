-- 새 저장 정책을 기존 기록에도 적용한다. 메뉴·공공서비스 신청 테이블은 변경하지 않는다.
DELETE FROM hesitation_log
WHERE NOT (
    log_type = 'help'
    OR (log_type = 'judgment'
        AND COALESCE(json_type(payload_json, '$.signals') = 'array', 0)
        AND COALESCE(json_array_length(payload_json, '$.signals') > 0, 0))
    OR (log_type = 'behavior'
        AND COALESCE(json_extract(payload_json, '$.event.type') = 'task_attempt_snapshot', 0))
);
