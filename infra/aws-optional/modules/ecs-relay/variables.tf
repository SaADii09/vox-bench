variable "vpc_id" {
  description = "VPC ID hosting the ECS cluster/task/service."
  type        = string
}

variable "subnet_ids" {
  description = "Subnet IDs for the awsvpc task ENIs (new-VPC path uses public subnets)."
  type        = list(string)
}

variable "alb_target_group_arn" {
  description = "ARN of the relay target group (port 8080) from modules/alb."
  type        = string
}

variable "image_uri" {
  description = "relay-rs container image URI (ECR)."
  type        = string
}

variable "environment" {
  description = "Environment name embedded in resource names."
  type        = string
}