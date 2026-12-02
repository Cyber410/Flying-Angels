# Scaling the current ECS/Fargate deployment

Reviewed: **November 25, 2026**.

This is a scaling design and implementation guide for Flying Angels' documented ECS/Fargate deployment. It describes the repository configuration, not a live inspection of AWS. Shared sessions and Service Auto Scaling are proposed work; this document does not enable them or claim that multiple-replica production behavior has been verified.

See [AWS deployment and operations](aws-deployment.md) for the existing service, networking and release setup, and [deployment options and costs](deployment-options-and-costs.md) for the budget model.

## What scaling means for this application

| Approach | What changes | When it helps | Limitation |
| --- | --- | --- | --- |
| Vertical scaling | Allocate more CPU/memory to each Fargate task through a new task-definition revision | A task is CPU-constrained or needs more memory for Java, imports or other work | A single task remains a failure point; replacing it currently loses its in-memory sessions |
| Horizontal scaling | Increase the ECS service's desired number of identical tasks | Independent requests can be distributed across more application replicas | Shared sessions and a database connection budget are required first |
| Database scaling | Tune queries/indexes, adjust RDS resources, or introduce an appropriate database architecture | MySQL is the bottleneck | Additional application tasks alone cannot fix slow queries or database saturation |

An ECS service can replace an unhealthy task to maintain its desired count. That recovery mechanism is different from configuring Service Auto Scaling to increase capacity when demand rises. Fargate supplies the runtime capacity; this deployment does not need a separately managed EC2 worker cluster or a migration to Kubernetes to add tasks. [ECS Service Auto Scaling](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service-auto-scaling.html).

## Current topology and the intended scaled topology

The deployment guide specifies one **Linux/x86 Fargate task with 0.5 vCPU / 2 GiB**, containing `frontend` (Nginx) and `backend` (Spring Boot). That allocation is for the complete task. Nginx serves React and forwards `/api/` to the backend at `127.0.0.1:8080` inside the same task. The ALB forwards HTTPS application traffic to the task's frontend port 80. MySQL lives in RDS.

Increasing desired count to two duplicates **both containers together**. It does not independently scale only the backend. Each task receives its own network interface/IP, so both copies can use the same container ports. Containers inside each task can continue communicating through localhost. [ECS task networking](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/task-networking-awsvpc.html).

The following diagram shows the proposed two-task arrangement after shared sessions are implemented:

```mermaid
flowchart TD
    Browser[Browser] --> ALB[HTTPS Application Load Balancer]
    subgraph AZA[Availability Zone A]
        subgraph TaskA[Fargate task A]
            NginxA[Nginx frontend] --> BackendA[Spring Boot backend]
        end
    end
    subgraph AZB[Availability Zone B]
        subgraph TaskB[Fargate task B]
            NginxB[Nginx frontend] --> BackendB[Spring Boot backend]
        end
    end
    ALB --> NginxA
    ALB --> NginxB
    BackendA --> RDS[Shared RDS MySQL: application data and proposed JDBC sessions]
    BackendB --> RDS
```

Both tasks use the same database, compatible application version, stable encryption key and authentication configuration. ECS registers eligible task IPs in the ALB's existing **IP-type target group**; users keep using the same domain. Configure service subnets in both Availability Zones and verify actual task placement rather than assuming that two replicas have automatically established zone redundancy.

This adds application redundancy. A Single-AZ database or an unavailable shared session store can still affect both replicas; full availability depends on those shared services as well.

The current same-task proxy trust boundary remains relevant: ALB reaches Nginx, Nginx reaches its own backend, and backend reaches RDS. Keep backend port 8080 and MySQL port 3306 private. Retain the subnet-specific ALB proxy allowlist and secure cookies from the deployment guide.

## Prerequisite: share login and CSRF sessions

`AuthConfiguration` currently creates `HttpSessionSecurityContextRepository` and `HttpSessionCsrfTokenRepository`. With no shared-session implementation installed, sessions live in each backend process. A login handled by task A can therefore be unavailable to a subsequent request handled by task B. Task replacement can also invalidate the only stored copy.

ALB stickiness can temporarily keep requests on one task, but it does not preserve a session after that task fails or is replaced. It is not a substitute for shared-session recovery.

### Proposed first implementation: Spring Session JDBC

JDBC-backed sessions can reuse the existing RDS MySQL database, avoiding an additional Redis service at this stage. They add database reads/writes, so measure that load before increasing replica counts. [Spring Session JDBC guide](https://docs.spring.io/spring-session/reference/guides/boot-jdbc.html).

Implementation steps, not changes already made:

1. Add `spring-boot-starter-session-jdbc` to `backend/pom.xml`, using Spring Boot's dependency management rather than selecting an unrelated Spring Session version.
2. Add the MySQL session tables and indexes in the **next unused Flyway migration**. Use the schema supplied by the dependency version selected by Spring Boot; do not modify an existing applied migration.
3. Set `spring.session.jdbc.initialize-schema=never` after schema creation is managed by Flyway. Preserve the existing 30-minute session policy, Secure/HttpOnly cookies, CSRF checks and account/security-version revalidation.
4. Ensure the shared-session filter is active for login and all protected requests. Verify serialization of the session principal and CSRF state, expiry and cleanup using two separate backend processes.
5. Migrate the schema before admitting traffic from the shared-session release. Plan for a one-time sign-in after moving from memory-only sessions; old sessions are not automatically copied from task memory.
6. Validate two replicas manually before enabling automatic scaling. Also test session compatibility across application versions during rolling deployments and rollback.

Redis-backed sessions are an alternative if measurements justify a separate store. That requires Redis connectivity, authentication, expiry policy, availability configuration and a revised cost estimate. [Spring Session Redis guide](https://docs.spring.io/spring-session/reference/guides/boot-redis.html).

## Other prerequisites before increasing replicas

| Area | Existing mechanism or constraint | Required validation or change |
| --- | --- | --- |
| Application state | Core records, programs and notifications persist in MySQL | Verify a record written through one task is visible through another; keep durable state out of container-local files |
| Reminder workers | Each enabled backend starts `ReminderWorker`; `ReminderService.sendDue()` locks the meet, and delivery rows have a recipient/delivery-key uniqueness constraint | Run workers concurrently in separate processes and verify one reminder per eligible recipient/meet/day; monitor lock waits and polling work |
| Invitation/recovery email | Outbox/recovery code uses database claims, locks and leases | Test competing workers, lease expiry, retries and process failure. SMTP acceptance followed by a process crash can still cause a retry; do not claim exactly-once email delivery |
| Database pool | Each backend replica owns its connection pool | Set and measure a total connection budget, including overlapping tasks during deployment |
| Readiness | The documented backend probe currently checks a TCP port; the frontend/ALB checks serve an application page | Add application readiness that reflects required dependencies. Verify the ALB stops routing to an unready task; a successful frontend page alone does not establish database readiness |
| Shutdown | Scale-in and deployments stop tasks | Coordinate Nginx/backend graceful shutdown, task stop timeouts and ALB draining with the longest supported upload/import/API request |
| Configuration | Every task loads authentication, timezone and encryption settings | Keep the database endpoint, `APP_MAIL_OUTBOX_KEY`, cookie settings and reminder timezone consistent |

Local sequential deduplication tests do not establish concurrent behavior across real replicas. Keep concurrent worker tests as a separate acceptance check. Avoid increasing worker count just to increase HTTP capacity if worker polling or SMTP limits become the bottleneck; a separate worker service is a future option, not required for the first two-task trial.

For connection budgeting, use:

```text
Peak application connections = maximum simultaneous backend tasks × pool size per task
Database connection budget  = peak application connections + migration/maintenance/monitoring reserve
```

For example, **if** the pool is set to 10, maximum desired count is 4 and rolling deployment allows 200% capacity, up to 8 backend tasks can overlap: **8 × 10 = 80 connections**, before reserve. This is an illustrative configuration, not the current measured pool size or database limit. Include any additional pools and session/worker database work in the assessment. [ECS rolling deployment limits](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/deployment-type-ecs.html).

## Step 1: size and test one task

Before adding replicas, collect CPU, memory, request latency, error rate and database query/connection measurements for the documented task size. Include representative authenticated browsing, availability replies, program reads/publishing, imports and exports.

If a task is undersized, create a task-definition revision with a supported CPU/memory combination and deploy it through the normal release procedure. For example, **1 vCPU / 4 GiB** is a candidate to evaluate, not a capacity recommendation or a guarantee of improved throughput. Check Java heap/container memory behavior and retain the health checks, logging, secrets and network rules.

## Step 2: validate two tasks manually

Perform this in an isolated staging environment with a disposable dataset after the prerequisites above are implemented:

1. Confirm RDS is available, both task subnets have enough free IPs, the lab/account allows the desired Fargate capacity, and the task images/configuration have passed CI.
2. Increase the service desired count from one to two. Verify two healthy ALB targets and their Availability Zone placement.
3. Prove that authenticated requests are served by both task IDs using correlated application logs or a staging-only diagnostic. Do not treat successful requests with stickiness as proof of shared sessions.
4. Test login, role permissions, CSRF-protected writes, logout, session expiry, password recovery and account deactivation across both tasks.
5. Write/read programs and availability through different tasks, checking draft/published isolation and revision-conflict handling.
6. Run reminder and email workers concurrently and verify notification deduplication, cancellation and retry behavior.
7. Stop one staging task while exercising the application. Verify health detection, continued access through the remaining task, in-flight request behavior and ECS replacement. A request already interrupted by a failure can still fail; verify recovery rather than promising zero failed requests.
8. Verify scale-in to one task and a rolling release/rollback before configuring autoscaling.

Do not run a destructive failure test against the production service or use real athlete records for the trial.

## Step 3: configure ECS Service Auto Scaling

After the two-task test passes, register the existing ECS service as an Application Auto Scaling target. The resource identifier has the form `service/CLUSTER_NAME/SERVICE_NAME`, with scalable dimension `ecs:service:DesiredCount`. Set minimum/maximum capacity and a target-tracking policy through the ECS console or a reviewed infrastructure change. Confirm the lab/account permits the necessary Application Auto Scaling actions and service-linked role.

The following are **trial settings**, not enabled settings or proven production tuning:

| Setting | Initial trial | Reason |
| --- | --- | --- |
| Minimum tasks | 1 for a cost-focused demo; 2 for an application-redundancy trial | A minimum of one leaves a single serving task |
| Maximum tasks | 4, subject to capacity and database budget | Bounds compute spend and database connections; rolling replacement may temporarily exceed this desired count |
| First target metric | Average service CPU, target 60% | A starting hypothesis to test against the actual workload |
| Scale-out cooldown | 120 seconds initially | Tune to measured task startup and ALB readiness time |
| Scale-in cooldown | 300 seconds initially | Reduce rapid removal/recreation of capacity during fluctuating traffic |
| Memory | Monitor and alert initially | Add memory-based scaling only if measurements show that more replicas address the pressure |

The flow would be:

1. CloudWatch records the service metric.
2. A sustained breach of the configured target causes Application Auto Scaling to raise desired count within the maximum.
3. ECS starts additional copies of the existing task definition.
4. Healthy new targets begin receiving ALB traffic, sharing the same application data and sessions.
5. When demand falls, scaling policies can reduce desired count within the minimum, while tasks drain and stop.

Target tracking manages its own CloudWatch alarms. Scaling is not instantaneous, and insufficient metric data is not treated as low utilization. If additional policies are added, AWS prioritizes scale-out when any policy needs it and permits scale-in only when the relevant policies agree. [Target-tracking behavior](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/service-autoscaling-targettracking.html).

An ALB request-count-per-target policy is another option, but determine its target from load tests. Equal request counts can represent very different work for a program read versus a CSV import. If four tasks are busy while RDS is saturated, adding more application tasks may worsen contention; investigate database work rather than just increasing the maximum.

For a live service, a minimum above zero avoids a cold start. For lab shutdown, follow the next section: an active minimum or scaling policy can undo a manual desired-count reduction.

## Releases, shutdown and recovery

- **CI/CD:** the current CD workflow updates the task revision and reports the service desired count. It does not create scaling policies or configure capacity bounds. Keep autoscaling configuration in AWS or a separately reviewed infrastructure change; do not reset desired count to one on every release.
- **Deployment overlap:** choose minimum healthy and maximum task percentages that allow a replacement to become ready before retiring old tasks, within the connection/cost budget. Keep the existing deployment circuit breaker/rollback configuration.
- **Draining:** align target-group deregistration delay, application shutdown and Fargate task/container stop settings. Test a slow import/upload and an in-flight write during scale-in before reducing timeouts. [AWS connection-draining guidance](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/load-balancer-connection-draining.html).
- **Lab shutdown:** record the scaling configuration, suspend applicable dynamic/scheduled scaling actions or change capacity bounds through a reviewed operation, then set desired count to zero. Verify that no pending/running tasks return. Stop RDS only after application tasks have stopped. Retained resources can still charge.
- **Lab startup:** start RDS and wait for availability; restore the intended capacity bounds/policies and desired count; then verify healthy targets and authenticated application flows.
- **Database recovery:** retain backup/restore procedures. RDS Multi-AZ can improve database availability, but a traditional single-standby Multi-AZ deployment does not provide an extra read-serving node. Read replicas require explicit application read routing and consistency decisions. [RDS Multi-AZ behavior](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Concepts.MultiAZSingleStandby.html).

## Evidence required before claiming scalability

Run the same test dataset, request mix and duration with one and two replicas. Start with low concurrency, then increase gradually; proposed levels such as 10, 50 and 100 concurrent users are test points, not supported-user claims. Separate normal browsing from large imports and reminder/email processing. Agree on acceptable latency and error objectives before running the comparison.

| Check | Evidence to retain |
| --- | --- |
| Workload | User concurrency, request mix, dataset size, warm-up and test duration |
| Performance | Throughput, p50/p95 response times and unexpected error/timeout rate |
| Resources | Per-task/service CPU and memory; RDS CPU, connections, query latency and lock waits |
| Authentication | Requests handled by multiple task IDs without unexpected session loss or CSRF failures |
| Consistency | Cross-task record visibility, revision conflicts, publication isolation and no duplicated reminder rows |
| Recovery | Results and timings for task failure, replacement, scale-in and rolling release/rollback |
| Autoscaling | CloudWatch metrics and scaling activity showing scale-out/scale-in within the agreed bounds |
| Cost | Task-hours, deployment overlap, public IPs, ALB usage and database/session-store changes |

Adding tasks does not guarantee linear throughput growth. Record any database, network or worker bottleneck and retest after addressing it.

## Cost and future options

The [cost analysis](deployment-options-and-costs.md#detailed-ecsfargate-example) models one and two copies of the current task size, including ALB, IP and database allowances. More task-hours increase compute cost; larger tasks, overlapping releases, additional public IPs, a separate Redis service and upgraded RDS all affect the total. Reusing MySQL for sessions still has a resource cost that must be measured.

Keep the combined frontend/backend task for the first trial. Separate ECS services or static frontend hosting can be considered later if independent backend scaling would reduce cost or improve operations; that requires changes to API routing, networking and proxy trust. Swarm or Kubernetes would require equivalent session, data, worker and recovery work and are not prerequisites for scaling the current ECS service.
