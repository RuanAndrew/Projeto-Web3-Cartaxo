terraform {
  backend "s3" {
    bucket = "clinica-terraform-state-657718020202-us-east-1"
    key = "clinica/terraform.tfstate"
    region = "us-east-1"
    encrypt = true
    use_lockfile = true
  }
}