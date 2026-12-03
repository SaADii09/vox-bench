# Optional AWS skeleton (STRICTLY OPTIONAL — see README.md). The free-first stack is
# relay-rs -> Render, voice-py -> Hugging Face Spaces, web -> Vercel/Cloudflare Pages.

# Creates a new VPC only when no existing vpc_id is supplied.
module "vpc" {
  source  = "terraform-aws-modules/vpc/aws"
  version = "~> 5.0"
  count   = var.vpc_id == "" ? 1 : 0

  name = "vox-bench-${var.environment}"
  cidr = "10.20.0.0/16"

  azs = ["${var.aws_region}a", "${var.aws_region}b"]

  private_subnets = ["10.20.1.0/24", "10.20.2.0/24"]
  public_subnets  = ["10.20.101.0/24", "10.20.102.0/24"]

  # NAT gateway disabled on purpose: tasks run in public subnets with public IPs,
  # which avoids the ~$32/mo NAT cost. The skeleton is never applied for the
  # free-first benchmark path anyway.
  enable_nat_gateway = false
}

module "alb" {
  source = "./modules/alb"

  vpc_id      = var.vpc_id != "" ? var.vpc_id : module.vpc[0].vpc_id
  subnet_ids  = var.vpc_id != "" ? var.subnet_ids : module.vpc[0].public_subnets
  environment = var.environment
}

module "ecs_relay" {
  source = "./modules/ecs-relay"

  vpc_id     = var.vpc_id != "" ? var.vpc_id : module.vpc[0].vpc_id
  subnet_ids = var.vpc_id != "" ? var.subnet_ids : module.vpc[0].public_subnets

  alb_target_group_arn = module.alb.relay_target_group_arn
  image_uri            = var.relay_image_uri
  environment          = var.environment
}

module "ecs_voice" {
  source = "./modules/ecs-voice"

  vpc_id     = var.vpc_id != "" ? var.vpc_id : module.vpc[0].vpc_id
  subnet_ids = var.vpc_id != "" ? var.subnet_ids : module.vpc[0].public_subnets

  alb_target_group_arn = module.alb.voice_target_group_arn
  image_uri            = var.voice_image_uri
  environment          = var.environment
}