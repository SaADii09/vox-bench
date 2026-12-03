output "service_name" {
  description = "Name of the voice-py ECS service."
  value       = aws_ecs_service.this.name
}