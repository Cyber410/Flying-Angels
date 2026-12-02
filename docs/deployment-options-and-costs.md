# Deployment options and cost analysis

Reviewed: **November 25, 2026**. Currency: **USD**.

This document compares hosting approaches for Flying Angels. Published unit prices are linked to official sources; totals are planning estimates, not provider quotes or measurements of the current AWS account. No infrastructure has been provisioned or changed for this analysis.

For the existing AWS configuration and release procedure, see [ECS deployment and operations](aws-deployment.md). For development, see [local Docker setup](local-docker.md).

For the implementation path from one Fargate task to multiple replicas, including shared sessions, connection budgeting, autoscaling and failure tests, see [the ECS scaling guide](ecs-scaling.md).

## Current application and deployment constraints

- The application consists of a React frontend served by Nginx, a Spring Boot backend and MySQL. Use the production builds in `deploy/backend.Dockerfile` and `deploy/frontend.Dockerfile` when comparing runtime requirements. The root Compose setup is for development.
- The documented AWS design uses ECR, ECS/Fargate, an HTTPS Application Load Balancer (ALB), RDS MySQL, Secrets Manager and CloudWatch in **us-east-1**. One Fargate task contains both application containers and has a combined allocation of **0.5 vCPU / 2 GiB**. This describes the repository's deployment guide, not verified live resource settings.
- Login and CSRF sessions currently use backend-local HTTP sessions. Increasing backend replicas requires shared-session support and tests of login, logout, CSRF, password recovery and replica replacement. Load-balancer affinity alone does not preserve sessions when a replica is lost.
- All application replicas must use the same authoritative database. Additional MySQL containers with independent volumes do not create database replication or failover.
- Multiple reminder/email workers need verified deduplication, transaction/locking behavior and retry handling. Database migrations need a coordinated release procedure.
- These resource sizes are comparison assumptions. They do not establish a supported concurrent-user count; load tests must determine actual capacity.

[Spring Session](https://docs.spring.io/spring-session/reference/http-session.html) supports shared HTTP sessions. JDBC can reuse a relational database; Redis is another option. A separately hosted session store adds cost and another availability dependency.

## Options and trade-offs

| Option | Example arrangement | Scaling and availability | Operating responsibility |
| --- | --- | --- | --- |
| Single VM with Docker Compose | Nginx, backend and MySQL on one 4 GiB VM | Scale the VM vertically; one host failure affects the entire application | Team patches the OS, Docker and MySQL; manages TLS, backups and recovery |
| VM plus managed MySQL | Application containers on one VM; database on a managed service | Separates application and database operations, but the application VM and entry-level database can still be single points of failure | Team manages application server; provider manages database infrastructure within the selected plan |
| Docker Swarm | Three small manager nodes, application replicas, load balancer and separate database | Rolling updates and scheduling across hosts; database availability remains a separate design decision | Team manages hosts, manager quorum, networking, updates, backups and recovery |
| ECS/Fargate | Existing two-container task, ALB and RDS | Start with one task; add replicas/autoscaling after addressing sessions. Two tasks do not make a Single-AZ database highly available | AWS manages container hosts; team manages task configuration, application, database settings, alerts and releases |
| Managed Kubernetes, illustrated by EKS | Managed control plane, worker nodes, application Deployments/Services, load balancer and separate database | Replica management and configurable autoscaling; requires resource requests, metrics and availability configuration | Team also maintains Kubernetes manifests, supported versions, add-ons, access controls and workload configuration |
| Local Swarm/Kubernetes demonstration | Existing computer or local VMs running an alternative deployment | Useful for learning and replica demonstrations; a single physical computer does not demonstrate host-level high availability | Team manages the local cluster; no additional cloud hosting bill if existing hardware is used |

Docker recommends **three or five Swarm managers** for manager fault tolerance. In this small cost model the managers also run application workloads; dedicated worker nodes would add cost. A three-manager cluster can tolerate one manager failure while retaining quorum. [Docker manager guidance](https://docs.docker.com/engine/swarm/join-nodes/).

Kubernetes can adjust replica counts using CPU, memory or custom metrics once the necessary configuration and metrics services exist. It does not automatically remove database or session bottlenecks. [Kubernetes autoscaling](https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/).

## Cost assumptions

- Continuous operation for **730 hours per month**, Linux workloads and low traffic. A year is estimated as 12 monthly budgets.
- AWS examples use **us-east-1**, x86 Fargate and standard-support EKS. Other regions, architectures and support tiers can change pricing.
- VM examples use DigitalOcean's published Basic plan, or a comparable Lightsail bundle. Availability, included transfer and specific regional offerings must be checked before ordering.
- Monthly budgets include an explicit allowance for storage, backups, logs or small supporting resources as described below. These allowances are estimates, not published package prices.
- No student credits, free tiers, reserved commitments or Spot discounts are applied. Keep credits separate so the expected operating cost after graduation remains visible.
- Taxes, currency conversion, domain registration, email subscriptions, labour, substantial data transfer, a separate Redis service and AWS NAT Gateways are excluded. Add them when required.
- Estimates use small, non-HA database configurations unless stated otherwise. They are not equivalent-availability quotes. Multiple application nodes alone do not provide full application-and-database high availability.

## Monthly and annual planning budgets

| Arrangement | Basis of estimate | Monthly budget | Annual budget |
| --- | --- | --- | --- |
| One VM, Compose and local MySQL | $24 VM plus off-host backups and a small supporting-resource allowance | **$30–45** | **$360–540** |
| One VM plus managed MySQL | $24 VM + entry database from $15 + backup/supporting-resource allowance | **$45–75** | **$540–900** |
| Three-node Swarm plus managed MySQL | 3 × $24 VMs + database from $15 + $12 regional HTTP load balancer + backup/log allowance | **$110–160** | **$1,320–1,920** |
| ECS/Fargate with one task | Detailed AWS model below, with rounded budget headroom | **$75–120** | **$900–1,440** |
| ECS/Fargate with two tasks | Detailed AWS model below; shared sessions must first be implemented | **$100–150** | **$1,200–1,800** |
| EKS with two small worker nodes | $73 standard control plane + $60–100 worker-compute allowance + $10–20 worker-storage allowance + ALB/IP/database/log allowances | **$200–300+** | **$2,400–3,600+** |

The EKS worker allowances are sizing placeholders, not a quote for a particular EC2 instance type. Replace them with selected instance types, disks and Availability Zones in the pricing calculator. Node autoscaling, additional workers and EKS optional capabilities can increase costs.

Published starting points:

- DigitalOcean Basic: **4 GiB RAM / 2 vCPU / 80 GiB SSD = $24/month**. [Droplet pricing](https://www.digitalocean.com/pricing/droplets).
- Lightsail also lists a **4 GB Linux bundle with public IPv4 at $24/month**. Compare the actual region and transfer terms rather than assuming all VM plans are identical. [Lightsail pricing](https://aws.amazon.com/lightsail/pricing/).
- DigitalOcean managed MySQL: **single node from $15/month**. Its entry HA arrangement starts with a **$30 primary plus at least one $30 standby**, or **$60/month** for those two database nodes. Replacing the $15 entry database with that arrangement adds at least $45/month to the same comparison. [MySQL pricing](https://docs.digitalocean.com/products/databases/mysql/details/pricing/).
- DigitalOcean regional HTTP load balancer: **$12/month per node**. [Load-balancer pricing](https://docs.digitalocean.com/products/networking/load-balancers/details/pricing/).
- EKS control plane: **$0.10/hour**, approximately **$73/month**, during standard Kubernetes version support. Extended support is **$0.60/hour**, approximately **$438/month**, before workers or application services. [EKS pricing](https://aws.amazon.com/eks/pricing/).

## Detailed ECS/Fargate example

The following models the documented topology: public HTTPS ALB across two Availability Zones, public application task IPs for outbound access, and private RDS. No NAT Gateway is included. Task security groups still restrict inbound application traffic to the ALB.

AWS's published Linux/x86 example rates in us-east-1 are **$0.000011244 per vCPU-second** and **$0.000001235 per GB-second**. The first 20 GB of Fargate ephemeral storage is included; persistent database storage is a separate charge. [Fargate pricing](https://aws.amazon.com/fargate/pricing/).

```text
Seconds per comparison month = 730 × 3,600 = 2,628,000

One 0.5-vCPU / 2-GB task:
2,628,000 × (0.5 × 0.000011244 + 2 × 0.000001235) = $21.27

Two tasks of that size = $42.53
```

| Component | One application task | Two application tasks | Treatment |
| --- | ---: | ---: | --- |
| Fargate CPU and memory | $21.27 | $42.53 | Computed from published rates; size covers both containers per task |
| ALB hourly charge | $16.43 | $16.43 | 730 × $0.0225 |
| ALB capacity usage | $0–5.84 | $0–5.84 | Assumed average 0–1 LCU; not a maximum or a reserved capacity commitment |
| Public IPv4 | $10.95 | $14.60 | Assumes two ALB addresses plus one address per task, each at $0.005/hour |
| RDS instance and database storage | $20–40 | $20–40 | Planning allowance; select the actual class, storage and backup retention |
| Logs, ECR, secrets and additional backup allowance | $5–15 | $5–15 | Planning allowance; retention and image count affect usage |
| Estimated subtotal | **$73.65–109.49** | **$98.56–134.40** | Rounded line-item arithmetic |
| Rounded planning budget | **$75–120** | **$100–150** | Includes modest estimation headroom |

ALB capacity is billed according to actual usage; $5.84 assumes one LCU on average for 730 hours. Public ALB address counts can grow beyond this small baseline. [ALB pricing](https://aws.amazon.com/elasticloadbalancing/pricing/), [VPC/public IPv4 pricing](https://aws.amazon.com/vpc/pricing/).

The database allowance is not a verified RDS bill. RDS prices depend on instance class, region, storage, backup retention, CPU-credit consumption and Single-AZ/Multi-AZ selection. A highly available or larger database needs a revised calculation. [RDS MySQL pricing](https://aws.amazon.com/rds/mysql/pricing/).

This baseline does not include a separately billed session cache. Reusing MySQL for sessions still adds database work that must be measured; choosing managed Redis adds a new service cost.

## Demonstration versus continuous operation

For a demonstration, compute can run fewer hours, but the full bill does not fall in proportion to application runtime.

| Resource | What happens when application tasks stop? |
| --- | --- |
| Fargate task compute | Task compute charges end after tasks stop; retained services/resources can still charge |
| ALB | Continues charging while provisioned, even with no application tasks |
| RDS | Stopping the instance can reduce compute charges, but storage/backups remain; stopped instances automatically restart after seven days |
| ECR, logs and secrets | Retained images, log data and secrets can continue charging |
| EKS | Scaling application pods or worker nodes to zero does not remove the control-plane charge |

For example, 20 hours of one task's compute is about **$0.58**, using the same Fargate rates. That is a compute-only figure, not a 20-hour environment quote. Follow [presentation start/stop operations](aws-deployment.md) rather than assuming that ending a lab session stops all billing. [RDS stopping behavior](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_StopInstance.html).

An example NAT Gateway at **$0.045/hour** adds **$32.85/month before data processing and public-IP charges**; multiple Availability Zones can require multiple gateways. Add that cost if moving to a private-task topology that requires them. [VPC pricing](https://aws.amazon.com/vpc/pricing/).

## Recommendation and decision criteria

1. **Keep ECS/Fargate as the main deployment path.** The repository already has image publishing, release-digest handling and ECS delivery instructions, so this requires the least migration work.
2. **Address shared sessions before increasing application replicas.** Then measure throughput, response times, errors, database connections and behavior during replica replacement.
3. **Use a VM/Compose deployment when minimum cost is the primary objective**, accepting its operational work and failure points. Managed MySQL can reduce database maintenance but does not automatically make the application highly available.
4. **Use a separate Swarm or Kubernetes demonstration if orchestration is an assessment goal.** A local proof can demonstrate deployment/replica behavior; a multiple-host test is needed to establish host-failure recovery. A Kubernetes implementation is proposed work, not an existing deployment.
5. **Compare at the required availability level.** Include database redundancy, shared sessions, backups, operating effort and recovery objectives before choosing the lowest price.

Before purchasing or migrating, record the exact region, CPU/RAM, replica count, database class/storage, backup retention, networking and hours in an [AWS Pricing Calculator estimate](https://calculator.aws/) or the provider's equivalent. Compare estimates with actual bills after a measured trial; update this document when assumptions or prices change.
