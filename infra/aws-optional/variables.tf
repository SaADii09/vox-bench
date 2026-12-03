variable "aws_region" {
  description = "AWS region for all optional-AWS resources."
  type        = string
  default     = "us-east-1"
}

variable "environment" {
  description = "Environment name embedded in resource names (keep it short: names embed it)."
  type        = string
  default     = "dev"

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{0,9}$", var.environment))
    error_message = "environment must be 1-10 lowercase alphanumeric/dash characters so ALB (<=32) and IAM/SG names stay valid."
  }
}

variable "relay_image_uri" {
  description = "Container image URI for relay-rs (e.g. 123456789012.dkr.ecr.us-east-1.amazonaws.com/vox-bench-relay:latest)."
  type        = string
}

variable "voice_image_uri" {
  description = "Container image URI for voice-py (e.g. 123456789012.dkr.ecr.us-east-1.amazonaws.com/vox-bench-voice:latest)."
  type        = string
}

variable "vpc_id" {
  description = "Existing VPC ID to reuse. Leave empty (\"\") to let this stack create a new VPC via the terraform-aws-modules/vpc module."
  type        = string
  default     = ""

  validation {
    condition     = var.vpc_id == "" || length(var.subnet_ids) > 0
    error_message = "subnet_ids must contain at least one subnet when vpc_id is set (existing VPCs are not re-inventoried by this skeleton)."
  }
}

variable "subnet_ids" {
  description = "Existing subnet IDs for the ALB and ECS tasks when reusing a VPC. Ignored when vpc_id is empty (new VPC's public subnets are used)."
  type        = list(string)
  default     = []
}