# TASK-PI-001: Query и Realtime

**Статус:** Command API и Driver Snapshot подключены на стороне frontend  
**Дата:** 2026-08-15

## Что реализовано

- первичная загрузка snapshot одного известного taxi/order через Query API;
- передача серверного `availableActions` в Platform Interface Runtime;
- получение начального snapshot и `entity.updated` через WebSocket;
- игнорирование heartbeat `ping`;
- reconnect с экспоненциальной задержкой;
- восстановление актуального состояния из snapshot после reconnect;
- остановка WebSocket и таймеров при завершении Runtime;
- нормализация HTTP-ошибок на границе Backend Adapter;
- автоматическое переключение между серверным и legacy Provider.
- загрузка агрегата водителя через `GET /api/realtime/snapshot/taxi/driver/{userId}`;
- отправка lifecycle intents через `POST /api/commands/taxi/order/{orderId}`;
- `schemaVersion`, `commandId`, `correlationId` и `Idempotency-Key` для каждой команды;
- временный recovery polling Driver Snapshot, пока события заказа не проецируются
  в realtime-канал водителя.

Весь доступ выполняется через `FsmOrderSnapshotTransport` и
`DomainApiSnapshotProvider`. Platform Channel не обращается к этим endpoint
напрямую.

## Настройка

Минимальная конфигурация:

```dotenv
REACT_APP_FSM_API_URL=https://fsm.example.test
REACT_APP_FSM_ORDER_ID=42
```

Дополнительные параметры:

```dotenv
REACT_APP_FSM_API_TOKEN=test-token
REACT_APP_FSM_WS_URL=wss://fsm.example.test
REACT_APP_FSM_WS_TOKEN_QUERY_PARAM=access_token
REACT_APP_FSM_DRIVER_USER_ID=205
REACT_APP_FSM_DRIVER_POLL_MS=5000
```

Последний параметр используется только при наличии gateway, который официально
принимает токен в query string. Текущая серверная реализация такого механизма не
содержит. Токен в React environment является публичным для пользователя сборки и
не подходит для production-секрета.

## Что пока не закрыто

Command API и Driver Snapshot больше не являются отсутствующими контрактами, но
TASK-PI-001 пока нельзя принять полностью:

1. Driver Snapshot содержит только `orderId/coreOrderId/state/mode/bState`,
   описание, цену и действия. Для реальной карты и полной карточки заказа нужны
   адреса, координаты, время, данные пассажира, назначенного водителя и автомобиля.
2. События `taxi/order/{orderId}` не проецируются в `taxi/driver/{userId}`.
   Временно frontend повторяет Query каждые пять секунд.
3. Текущий серверный WebSocket принимает Bearer только в HTTP-заголовке, который
   браузерный `WebSocket` установить не может. Query token сервер не читает.
4. Для живого интеграционного прогона нужны URL, CORS, API key, БД и запущенный
   worker, чтобы проверить путь `202 Accepted -> transition -> updated Snapshot`.

## Локальная проверка

- 27 test suites, 121 test — пройдены, включая сквозной тест
  Query/Realtime → Backend Adapter → Platform Runtime → Surface cleanup;
- TypeScript `--noEmit` — пройден;
- lint новых Platform Interface и Backend Adapter файлов — пройден;
- production build — собран;
- исходные `interaction-contract` и `map-channel` не изменены.

Живой серверный прогон не выполнялся: для него нужны адрес тестового FSM API,
совместимая браузерная авторизация, API key и тестовый водитель с заказами.
