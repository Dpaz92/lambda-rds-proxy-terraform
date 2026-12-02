data "archive_file" "lambda" {
  type        = "zip"
  source_file = "${path.module}/../app/dist/index.mjs"
  output_path = "${path.module}/build/lambda.zip"
}

data "aws_iam_policy_document" "lambda_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "lambda" {
  name               = "${var.name}-lambda"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

resource "aws_iam_role_policy_attachment" "lambda_vpc" {
  role       = aws_iam_role.lambda.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaVPCAccessExecutionRole"
}

locals {
  # arn:aws:rds:<region>:<account>:db-proxy:prx-xxxx -> prx-xxxx
  proxy_resource_id = element(split(":", aws_db_proxy.this.arn), 6)
}

# Least privilege: connect only through this proxy, only as this DB user.
data "aws_iam_policy_document" "lambda_db_connect" {
  statement {
    actions = ["rds-db:connect"]
    resources = [
      "arn:aws:rds-db:${var.region}:${data.aws_caller_identity.current.account_id}:dbuser:${local.proxy_resource_id}/${var.db_username}"
    ]
  }
}

resource "aws_iam_role_policy" "lambda_db_connect" {
  role   = aws_iam_role.lambda.id
  policy = data.aws_iam_policy_document.lambda_db_connect.json
}

resource "aws_cloudwatch_log_group" "lambda" {
  name              = "/aws/lambda/${var.name}-api"
  retention_in_days = var.log_retention_days
}

resource "aws_lambda_function" "api" {
  function_name    = "${var.name}-api"
  role             = aws_iam_role.lambda.arn
  runtime          = "nodejs20.x"
  architectures    = ["arm64"]
  handler          = "index.handler"
  filename         = data.archive_file.lambda.output_path
  source_code_hash = data.archive_file.lambda.output_base64sha256
  memory_size      = 256
  timeout          = 10

  vpc_config {
    subnet_ids         = aws_subnet.private[*].id
    security_group_ids = [aws_security_group.lambda.id]
  }

  environment {
    variables = {
      DB_HOST = aws_db_proxy.this.endpoint
      DB_PORT = "5432"
      DB_NAME = var.db_name
      DB_USER = var.db_username
    }
  }

  logging_config {
    log_format = "JSON"
    log_group  = aws_cloudwatch_log_group.lambda.name
  }

  depends_on = [
    aws_iam_role_policy_attachment.lambda_vpc,
    aws_db_proxy_target.this,
  ]
}
