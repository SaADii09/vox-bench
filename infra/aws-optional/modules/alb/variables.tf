variable "vpc_id" {
  description = "VPC ID hosting the ALB and target groups."
  type        = string
}

variable "subnet_ids" {
  description = "Public subnet IDs for the internet-facing ALB (2+ recommended)."
  type        = list(string)
}

variable "environment" {
  description = "Environment name embedded in resource names."
  type        = string
}