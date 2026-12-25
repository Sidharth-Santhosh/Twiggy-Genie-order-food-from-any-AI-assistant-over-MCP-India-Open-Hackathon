# Twiggy Genie — Automated Evaluation Report

- **Evaluated Intents:** 25
- **Task Success Rate:** 96.0% (24/25)
- **Constraint Violations:** 1
- **Average Tool Calls:** 2.88
- **Average Latency:** 72026 ms
- **Total Estimated Cost:** $0.174634

| ID | City | Diet | Status | Tools | Latency | Violations |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Bengaluru | veg | PASS | 5 | 74747ms | None |
| 2 | Mumbai | jain | PASS | 3 | 74077ms | None |
| 3 | Chennai | nonveg | PASS | 1 | 2112ms | None |
| 4 | Delhi | veg | PASS | 0 | 651ms | None |
| 5 | Pune | veg | PASS | 0 | 15283ms | None |
| 6 | Bengaluru | nonveg | PASS | 2 | 70916ms | None |
| 7 | Bengaluru | veg | PASS | 7 | 111421ms | None |
| 8 | Mumbai | nonveg | PASS | 4 | 69732ms | None |
| 9 | Delhi | jain | PASS | 3 | 63182ms | None |
| 10 | Hyderabad | veg | PASS | 5 | 119139ms | None |
| 11 | Pune | veg | PASS | 0 | 3828ms | None |
| 12 | Chennai | nonveg | PASS | 0 | 17873ms | None |
| 13 | Bengaluru | veg | PASS | 2 | 64048ms | None |
| 14 | Mumbai | veg | PASS | 2 | 69648ms | None |
| 15 | Delhi | nonveg | PASS | 7 | 200517ms | None |
| 16 | Hyderabad | jain | PASS | 3 | 44068ms | None |
| 17 | Pune | veg | PASS | 3 | 113179ms | None |
| 18 | Chennai | veg | PASS | 0 | 397ms | None |
| 19 | Bengaluru | nonveg | PASS | 3 | 89450ms | None |
| 20 | Mumbai | veg | PASS | 12 | 274909ms | None |
| 21 | Delhi | veg | FAIL | 0 | 0ms | Agent execution error: 413 {"error":{"message":"Request too large for model `qwen/qwen3.8-27b` in organization `org_01m9f80mr9et4rw88n6wxhzr6e` service tier `on_demand` on input tokens per minute (ITPM): Limit 7000, Requested 7200, please reduce your message size and try again. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing","type":"tokens","code":"rate_limit_exceeded"}} |
| 22 | Hyderabad | nonveg | PASS | 3 | 96070ms | None |
| 23 | Pune | jain | PASS | 4 | 96047ms | None |
| 24 | Chennai | veg | PASS | 3 | 106150ms | None |
| 25 | Bengaluru | veg | PASS | 0 | 23217ms | None |