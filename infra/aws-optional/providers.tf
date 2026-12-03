provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = "vox-bench"
      Environment = var.environment
      ManagedBy   = "terraform"
    }
  }
}