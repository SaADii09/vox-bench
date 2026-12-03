# infra/aws-optional — Optional AWS Deployment (STRICTLY OPTIONAL)

> **STRICTLY OPTIONAL. NEVER APPLIED BY CI OR THE DEFAULT DEPLOY PATH.**
> VoxBench ships **free-first**. This Terraform skeleton exists only as a documented
> alternative AWS topology (VPC + ALB + ECS Fargate for relay-rs / voice-py) and is
> intentionally **not wired into any deploy script or workflow**.

## Free-First Stack (the real deployment path)

| Component | Service | Free target |
| --- | --- | --- |
| `services/relay-rs` (Rust relay + chaos engine) | Render | Free Web Service (Docker) |
| `services/voice-py` (VAD + streaming voice pipeline) | Hugging Face Spaces | Docker CPU (or Render) |
| `apps/web` (Next.js TTFA waterfall UI) | Vercel / Cloudflare Pages | Vercel Hobby / CF Pages |

If you are here for the benchmark, **you do not need AWS at all.** Use the free-first
stack; come back to this directory only if you deliberately want an AWS variant.

## What this skeleton contains

- Root config: `versions.tf`, `providers.tf`, `variables.tf`, `main.tf`, `outputs.tf`
  (providers: `aws ~> 5.0`, `random ~> 3.6`, `terraform >= 1.9.0`).
- `modules/alb`: application load balancer + security group (80 in, all out), two target
  groups (`relay` on 8080, `voice` on 8000, both health-checking `/health`), and an HTTP
  listener with a **fixed-response default action** (skeleton only — no routing rules).
- `modules/ecs-relay`: ECS cluster, Fargate task definition (512 CPU / 1024 MB,
  `RUST_LOG=info`) and service wired to the relay target group.
- `modules/ecs-voice`: same shape for `voice-py` (1024 CPU / 2048 MB, port 8000,
  `VAD_MODE=energy`).
- A conditional `module "vpc"` (`terraform-aws-modules/vpc/aws ~> 5.0`): created only
  when `vpc_id` is empty; otherwise your existing `vpc_id` + `subnet_ids` are used.
  The new VPC disables the NAT gateway (tasks run in public subnets with public IPs).

## Prerequisites

1. **AWS CLI** configured with credentials (`aws sts get-caller-identity` works) and
   permission to create VPC/ALB/ECS/IAM resources.
2. **Terraform >= 1.9** (`terraform version`).
3. **ECR repositories** for both images, e.g.:

   ```bash
   aws ecr create-repository --repository-name vox-bench-relay
   aws ecr create-repository --repository-name vox-bench-voice
   ```

   then build/push the containers (from each service directory):

   ```bash
   aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin <account>.dkr.ecr.us-east-1.amazonaws.com
   docker build -t <account>.dkr.ecr.us-east-1.amazonaws.com/vox-bench-relay:latest .
   docker push <account>.dkr.ecr.us-east-1.amazonaws.com/vox-bench-relay:latest
   # ...repeat for vox-bench-voice
   ```

## Usage

```bash
cd infra/aws-optional

terraform init

# New-VPC path (recommended for a dry run): creates the VPC, ALB and both services.
terraform plan \
  -var="aws_region=us-east-1" \
  -var="environment=dev" \
  -var="relay_image_uri=<account>.dkr.ecr.us-east-1.amazonaws.com/vox-bench-relay:latest" \
  -var="voice_image_uri=<account>.dkr.ecr.us-east-1.amazonaws.com/vox-bench-voice:latest"

terraform apply -var="aws_region=us-east-1" ... # same -var flags as plan

# Existing-VPC path: reuse your own VPC/subnets (VPC module is skipped).
terraform plan \
  -var="vpc_id=vpc-0abc123" \
  -var='subnet_ids=["subnet-0aaa","subnet-0bbb"]' \
  -var="relay_image_uri=..." \
  -var="voice_image_uri=..."
```

Outputs: `alb_dns_name`, `relay_service_url`, `voice_service_url`.

## ⚠️ Cost warning — THIS IS NOT FREE

Applying this stack creates billable AWS resources: an ALB (hourly + LCU charges),
ECS Fargate tasks (vCPU/memory-hours), CloudWatch Logs storage, and inter-AZ data
processing. There is **no free tier** for these beyond the initial 12-month trial
credits, and the ALB alone costs real money even at zero traffic. Only run this if
you have explicitly budgeted for it; otherwise stay on the free-first stack above.

## Verification status

`terraform fmt -check` / `validate` were **not** run in this environment — the
`terraform` binary is unavailable here. The HCL was verified by careful inspection
only (declared variables, resource schemas, module wiring). Run `terraform init +
validate` yourself before trusting a plan.