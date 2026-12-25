# Twiggy Genie — Automated Evaluation Report

- **Evaluated Intents:** 25
- **Task Success Rate:** 92.0% (23/25)
- **Constraint Violations:** 2
- **Average Tool Calls:** 2.2
- **Average Latency:** 46146 ms
- **Total Estimated Cost:** $0.11984

| ID | City | Diet | Status | Tools | Latency | Violations |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Bengaluru | veg | PASS | 8 | 56138ms | None |
| 2 | Mumbai | jain | PASS | 4 | 107348ms | None |
| 3 | Chennai | nonveg | PASS | 0 | 14799ms | None |
| 4 | Delhi | veg | PASS | 0 | 12684ms | None |
| 5 | Pune | veg | PASS | 0 | 13821ms | None |
| 6 | Bengaluru | nonveg | PASS | 1 | 30419ms | None |
| 7 | Bengaluru | veg | PASS | 8 | 155896ms | None |
| 8 | Mumbai | nonveg | PASS | 4 | 47662ms | None |
| 9 | Delhi | jain | PASS | 0 | 12666ms | None |
| 10 | Hyderabad | veg | PASS | 1 | 27829ms | None |
| 11 | Pune | veg | PASS | 0 | 14769ms | None |
| 12 | Chennai | nonveg | PASS | 0 | 12685ms | None |
| 13 | Bengaluru | veg | PASS | 2 | 55929ms | None |
| 14 | Mumbai | veg | PASS | 2 | 62392ms | None |
| 15 | Delhi | nonveg | PASS | 6 | 68982ms | None |
| 16 | Hyderabad | jain | PASS | 0 | 14499ms | None |
| 17 | Pune | veg | PASS | 0 | 13854ms | None |
| 18 | Chennai | veg | PASS | 0 | 15733ms | None |
| 19 | Bengaluru | nonveg | PASS | 1 | 29958ms | None |
| 20 | Mumbai | veg | PASS | 8 | 125941ms | None |
| 21 | Delhi | veg | PASS | 6 | 171999ms | None |
| 22 | Hyderabad | nonveg | PASS | 4 | 86183ms | None |
| 23 | Pune | jain | PASS | 0 | 1455ms | None |
| 24 | Chennai | veg | FAIL | 0 | 0ms | Agent execution error: 429 {"error":{"message":"Rate limit reached for model `openai/gpt-oss-120b` in organization `org_01m9f80mr9et4rw88n6wxhzr6e` service tier `on_demand` on requests per day (RPD): Limit 100, Used 100, Requested 1. Please try again in 14m24s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing","type":"requests","code":"rate_limit_exceeded"}} |
| 25 | Bengaluru | veg | FAIL | 0 | 0ms | Agent execution error: 429 {"error":{"message":"Rate limit reached for model `openai/gpt-oss-120b` in organization `org_01m9f80mr9et4rw88n6wxhzr6e` service tier `on_demand` on requests per day (RPD): Limit 100, Used 100, Requested 1. Please try again in 14m24s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing","type":"requests","code":"rate_limit_exceeded"}} |