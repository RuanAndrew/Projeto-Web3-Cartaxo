




data "aws_vpc" "selected" {
  id = var.vpc_id
}



data "aws_subnets" "public" {
  filter {
    name   = "vpc-id"
    values = [data.aws_vpc.selected.id]
  }

  filter {
    name   = "map-public-ip-on-launch"
    values = ["true"]
  }
}



data "aws_route_table" "main" {
  vpc_id = data.aws_vpc.selected.id

  filter {
    name   = "association.main"
    values = ["true"]
  }
}


data "aws_subnet" "selected" {
  id = local.selected_subnet_id
}


data "aws_security_group" "selected" {
  for_each = toset(var.security_group_ids)

  id = each.value
}







data "aws_ami" "ubuntu" {
  count = var.ami_id == null ? 1 : 0

  most_recent = true
  owners      = ["099720109477"]

  filter {
    name   = "name"
    values = ["ubuntu/images/hvm-ssd-gp3/ubuntu-noble-24.04-amd64-server-*"]
  }

  filter {
    name   = "architecture"
    values = ["x86_64"]
  }

  filter {
    name   = "virtualization-type"
    values = ["hvm"]
  }

  filter {
    name   = "root-device-type"
    values = ["ebs"]
  }

  filter {
    name   = "state"
    values = ["available"]
  }
}



locals {

  selected_subnet_id = var.subnet_id != null ? (
    var.subnet_id
    ) : (
    sort(data.aws_subnets.public.ids)[0]
  )

  selected_ami_id = var.ami_id != null ? (
    var.ami_id
    ) : (
    data.aws_ami.ubuntu[0].id
  )


  has_internet_gateway_route = anytrue([
    for route in data.aws_route_table.main.routes :
    route.cidr_block == "0.0.0.0/0" &&
    startswith(coalesce(try(route.gateway_id, null), ""), "igw-")
  ])


  security_groups_match_vpc = alltrue([
    for security_group in values(data.aws_security_group.selected) :
    security_group.vpc_id == data.aws_vpc.selected.id
  ])
}





resource "aws_instance" "app" {
  ami           = local.selected_ami_id
  instance_type = var.instance_type


  subnet_id                   = data.aws_subnet.selected.id
  associate_public_ip_address = var.associate_public_ip_address

  vpc_security_group_ids = var.security_group_ids


  key_name             = var.key_name
  iam_instance_profile = var.iam_instance_profile


  user_data = file("${path.module}/user_data.sh")

  user_data_replace_on_change = false

  monitoring = var.enable_detailed_monitoring


  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 2
  }


  root_block_device {
    volume_size           = var.root_volume_size
    volume_type           = var.root_volume_type
    encrypted             = var.root_volume_encrypted
    delete_on_termination = var.delete_volume_on_termination

    tags = {
      Name = "${var.instance_name}-root"
    }
  }


  tags = {
    Name = var.instance_name
  }

  lifecycle {


    ignore_changes = [
      ami
    ]


    precondition {
      condition = (
        data.aws_subnet.selected.vpc_id ==
        data.aws_vpc.selected.id
      )

      error_message = "A subnet selecionada não pertence à VPC configurada."
    }


    precondition {
      condition = (
        !var.associate_public_ip_address ||
        data.aws_subnet.selected.map_public_ip_on_launch
      )

      error_message = "A subnet selecionada não permite atribuição automática de IPv4 público."
    }


    precondition {
      condition = (
        !var.associate_public_ip_address ||
        local.has_internet_gateway_route
      )

      error_message = "A tabela de rotas principal da VPC não possui uma rota padrão para um Internet Gateway."
    }


    precondition {
      condition     = local.security_groups_match_vpc
      error_message = "Um ou mais Security Groups não pertencem à VPC configurada."
    }
  }
}
