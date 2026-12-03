output "alb_dns_name" {
  description = "DNS name of the optional ALB."
  value       = module.alb.alb_dns_name
}

output "relay_service_url" {
  description = "Placeholder URL for relay-rs. The ALB listener is a skeleton fixed-response default; add host/path routing to the relay target group before real use."
  value       = "http://${module.alb.alb_dns_name}"
}

output "voice_service_url" {
  description = "Placeholder URL for voice-py. The ALB listener is a skeleton fixed-response default; add host/path routing to the voice target group before real use."
  value       = "http://${module.alb.alb_dns_name}"
}