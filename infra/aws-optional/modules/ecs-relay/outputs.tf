output "service_name" {
  description = "Name of the relay-rs ECS service."
  value       = aws_ecs_service.this.name
}