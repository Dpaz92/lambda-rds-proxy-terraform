# Serverless API on AWS Lambda + RDS Proxy (PostgreSQL), with Terraform

A small but production-shaped reference: a TypeScript REST API on AWS Lambda that talks to
PostgreSQL through **RDS Proxy** with **IAM authentication**, all provisioned with **Terraform**
and tested in **GitHub Actions**.

It is meant to show how I set up this kind of stack for clients: least-privilege IAM, no database
passwords in code or in Terraform state, private networking, connection pooling for Lambda, and a CI
pipeline that tests against a real database.

```mermaid
flowchart LR
  client([Client]) -->|HTTPS| apigw[API Gateway<br/>HTTP API]
  apigw --> lambda[Lambda<br/>Node.js 20 · TypeScript]
  subgraph VPC [VPC · private subnets only]
    lambda -->|TLS + IAM token| proxy[RDS Proxy]
    proxy --> db[(RDS PostgreSQL 16<br/>encrypted)]
  end
  proxy -.reads credentials.-> sm[Secrets Manager<br/>RDS-managed secret]
```

## Design decisions

| Decision | Why |
| --- | --- |
| **RDS Proxy** in front of PostgreSQL | Every concurrent Lambda container opens its own connection. Without a proxy, a traffic spike exhausts `max_connections`. The proxy pools and reuses them. |
| **IAM auth** from Lambda to the proxy | The function signs a 15-minute token with its own role. There is no DB password in the function, in env vars or in GitHub. |
| `manage_master_user_password = true` | RDS generates and rotates the master password in Secrets Manager, so it never appears in Terraform state. Only the proxy can read it. |
| **No NAT gateway** | Token signing is local and the function only talks to the proxy, so it needs no internet access. That removes the NAT cost (≈ 32 USD/month per AZ) and an attack surface. |
| Security groups chained Lambda → Proxy → DB on 5432 only | Nothing else can reach the database, and the DB is not publicly accessible. |
| `rds-db:connect` scoped to one proxy and one DB user | Least privilege at the IAM level, not only at the network level. |
| `rds.force_ssl = 1`, proxy `require_tls` | Encryption in transit end to end. |
| Pool `max: 1` per container, reused across invocations | The right size for Lambda: one container handles one request at a time, and the proxy does the pooling. |
| Keyset pagination | Stable and index-friendly, unlike `OFFSET`. |
| GitHub Actions deploy through **OIDC** | Short-lived credentials, restricted to `main` of this repo, allowed only to update this one function. |
| ARM64 (Graviton) Lambda | About 20% cheaper per GB-second than x86. |

## API

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Checks the database connection |
| `GET` | `/items?limit=20&cursor=<id>` | Lists items, newest first, with keyset pagination |
| `POST` | `/items` | Creates an item: `{ "name": "Brake pad", "priceCents": 1999, "description": "optional" }` |
| `GET` | `/items/{id}` | Gets one item |

Invalid input returns `400` with every issue listed, and unknown ids return `404`.

## Repository layout

```
app/                  TypeScript Lambda (handler, validation, repository, migrations) + tests
infra/                Terraform: VPC, security groups, RDS, RDS Proxy, Lambda, API Gateway, OIDC role
.github/workflows/    CI (typecheck, unit + integration tests, terraform fmt/validate) and deploy
docker-compose.yml    Local PostgreSQL for the integration tests
```

## Run the tests locally

```sh
docker compose up -d
cd app
npm install
npm run typecheck
DB_HOST=localhost DB_USER=app DB_PASSWORD=app DB_NAME=app npm test
```

Without `DB_HOST`, only the unit tests run.

## Deploy

Requirements: Terraform ≥ 1.6, Node.js 20, AWS credentials.

```sh
cd app && npm ci && npm run build && cd ..
cd infra
terraform init
terraform apply -var-file=example.tfvars   # edit github_repository first, or leave it empty

curl "$(terraform output -raw api_url)/health"
curl -X POST "$(terraform output -raw api_url)/items" \
  -H 'content-type: application/json' \
  -d '{"name":"Brake pad","priceCents":1999}'
```

Creating the RDS instance and the proxy takes about 10–15 minutes.

**Cost:** while it is running, the main costs are the `db.t4g.micro` instance and RDS Proxy, which
is billed per vCPU of the instance (with a minimum). Lambda and API Gateway stay close to zero at demo
traffic. Check current prices for your region, and run `terraform destroy` when you are done.

For real use, add a remote state backend (an example is in `infra/versions.tf`), set
`deletion_protection = true`, and consider Multi-AZ.

## License

MIT
