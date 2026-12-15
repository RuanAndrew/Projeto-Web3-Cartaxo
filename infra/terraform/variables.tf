variable "aws_region" {
  description = "Região AWS utilizada pelo projeto."
  type        = string
  default     = "us-east-1"
}


variable "project_name" {
  description = "Nome do projeto utilizado nas tags dos recursos."
  type        = string
  default     = "clinica-multiprofissional"
}

variable "environment" {
  description = "Identificação do ambiente implantado."
  type        = string
  default     = "academic-demo"
}

variable "instance_name" {
  description = "Nome da instância EC2."
  type        = string
  default     = "clinica-demo"
}


variable "instance_type" {
  description = "Tipo da instância EC2."
  type        = string
  default     = "t3.large"
}

variable "ami_id" {
  description = "AMI da instância. Quando null, será selecionada dinamicamente."
  type        = string
  default     = null
  nullable    = true
}

variable "subnet_id" {
  description = "Subnet da EC2. Quando null, será selecionada pelo Terraform."
  type        = string
  default     = null
  nullable    = true
}

variable "associate_public_ip_address" {
  description = "Define se a instância receberá um IPv4 público."
  type        = bool
  default     = true
}


variable "key_name" {
  description = "Key Pair existente na AWS para acesso SSH."
  type        = string
  default     = "vockey"
}

variable "iam_instance_profile" {
  description = "Instance Profile existente associado à EC2."
  type        = string
  default     = "LabInstanceProfile"
}

variable "security_group_ids" {
  description = "IDs dos Security Groups associados à instância."
  type        = list(string)
  default = [
    "sg-04bf0844ed23f9e23"
  ]

  validation {
    condition     = length(var.security_group_ids) > 0
    error_message = "Informe pelo menos um Security Group."
  }
}


variable "root_volume_size" {
  description = "Tamanho do volume raiz da EC2 em GiB."
  type        = number
  default     = 30

  validation {
    condition     = var.root_volume_size >= 8 && var.root_volume_size <= 100
    error_message = "O volume raiz deve possuir entre 8 e 100 GiB."
  }
}

variable "root_volume_type" {
  description = "Tipo do volume raiz EBS."
  type        = string
  default     = "gp3"

  validation {
    condition     = contains(["gp2", "gp3"], var.root_volume_type)
    error_message = "O tipo de volume deve ser gp2 ou gp3."
  }
}

variable "root_volume_encrypted" {
  description = "Define se o volume raiz EBS será criptografado."
  type        = bool
  default     = true
}

variable "delete_volume_on_termination" {
  description = "Remove o volume raiz quando a instância for encerrada."
  type        = bool
  default     = true
}


variable "enable_detailed_monitoring" {
  description = "Habilita monitoramento detalhado da instância EC2."
  type        = bool
  default     = false
}

variable "vpc_id" {
  description = "ID da VPC existente no AWS Academy Learner Lab."
  type        = string
  default     = "vpc-011b80b21d48aa6aa"

  validation {
    condition     = can(regex("^vpc-[0-9a-f]+$", var.vpc_id))
    error_message = "Informe um ID de VPC válido."
  }
}