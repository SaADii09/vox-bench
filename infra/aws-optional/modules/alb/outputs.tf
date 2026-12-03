output "alb_dns_name" {
  description = "ALB DNS name."
  value       = aws_lb.this.dns_name
}

output "relay_target_group_arn" {
  description = "Target group ARN for relay-rs (port 8080, health check /health)."
  value       = aws_lb_target_group.relay.arn
}

output "voice_target_group_arn" {
  description = "Target group ARN for voice-py (port 8000, health check /health)."
  value       = aws_lb_target_group.voice.arn
}