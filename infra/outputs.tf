output "api_url" {
  value = aws_apigatewayv2_stage.default.invoke_url
}

output "lambda_function_name" {
  value = aws_lambda_function.api.function_name
}

output "db_proxy_endpoint" {
  value = aws_db_proxy.this.endpoint
}

output "github_deploy_role_arn" {
  value = local.enable_github_oidc ? aws_iam_role.github_deploy[0].arn : null
}
