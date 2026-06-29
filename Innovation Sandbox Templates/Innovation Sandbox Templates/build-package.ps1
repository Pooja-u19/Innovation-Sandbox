<#
.SYNOPSIS
  Build the AI Lab Builder Lambda deployment package and upload it to S3.

.DESCRIPTION
  Compiles ai-lab-builder-handler.ts into JavaScript, zips it together
  with its npm dependencies, and uploads to the S3 bucket you'll pass
  to the CloudFormation stack as the CodeS3Bucket parameter.

  Run this BEFORE deploying InnovationSandbox-AILabBuilder.template the
  first time, and again whenever you edit ai-lab-builder-handler.ts.

  If the Lambda already exists (stack already deployed), pass -UpdateLambda
  to also push the new code to the live function without redeploying the
  stack.

.PARAMETER S3Bucket
  Name of the S3 bucket where the Lambda zip will be uploaded.
  Must already exist in your Hub account, in the same region as the stack.

.PARAMETER S3Key
  Object key for the zip. Defaults to 'ai-lab-builder.zip'.

.PARAMETER Region
  AWS region. Defaults to whatever your AWS CLI is configured for.

.PARAMETER UpdateLambda
  After uploading, also call aws lambda update-function-code to push the
  new zip to the live function. Use this for code-only updates after the
  CloudFormation stack is already deployed.

.PARAMETER FunctionName
  Name of the Lambda function to update. Only used with -UpdateLambda.
  Defaults to '<namespace>-ai-lab-builder' — pass it explicitly if your
  namespace isn't 'myisb'.

.EXAMPLE
  # First-time build:
  .\build-package.ps1 -S3Bucket my-isb-lambda-code -Region ap-south-1

.EXAMPLE
  # Edit handler.ts, then push code only (no stack update):
  .\build-package.ps1 -S3Bucket my-isb-lambda-code -Region ap-south-1 `
                      -UpdateLambda -FunctionName myisb-ai-lab-builder
#>

param(
    [Parameter(Mandatory=$true)]
    [string]$S3Bucket,

    [string]$S3Key = "ai-lab-builder.zip",

    [string]$Region,

    [switch]$UpdateLambda,

    [string]$FunctionName = "myisb-ai-lab-builder"
)

$ErrorActionPreference = "Stop"

# Resolve paths relative to this script
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$BuildDir = Join-Path $ScriptDir "build"
$HandlerSrc = Join-Path $ScriptDir "ai-lab-builder-handler.ts"
$ZipPath = Join-Path $BuildDir "ai-lab-builder.zip"

# Sanity checks
if (-not (Test-Path $HandlerSrc)) {
    throw "Cannot find $HandlerSrc - run this script from its own folder."
}
foreach ($cmd in @("node", "npm", "npx", "aws")) {
    if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
        throw "$cmd is not on PATH. Install Node.js (https://nodejs.org) and AWS CLI."
    }
}

# Clean and recreate the build directory
if (Test-Path $BuildDir) {
    Remove-Item -Recurse -Force $BuildDir
}
New-Item -ItemType Directory -Force -Path $BuildDir | Out-Null

Write-Host "[1/5] Setting up package.json in $BuildDir"
$pkg = @{
    name = "ai-lab-builder"
    version = "1.0.0"
    main = "index.js"
    dependencies = @{
        "@aws-sdk/client-bedrock-runtime" = "^3.700.0"
        "@aws-sdk/client-cloudformation" = "^3.700.0"
        "@aws-sdk/client-dynamodb" = "^3.700.0"
        "@aws-sdk/client-sts" = "^3.700.0"
        "@aws-sdk/lib-dynamodb" = "^3.700.0"
    }
    devDependencies = @{
        "@types/aws-lambda" = "^8.10.0"
        "@types/node" = "^20.0.0"
        "typescript" = "^5.3.0"
    }
} | ConvertTo-Json -Depth 4
Set-Content -Path (Join-Path $BuildDir "package.json") -Value $pkg -Encoding utf8

Write-Host "[2/5] Installing npm dependencies (this takes a minute)"
Push-Location $BuildDir
try {
    & npm install --silent 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "npm install failed" }
} finally {
    Pop-Location
}

Write-Host "[3/5] Copying and compiling TypeScript handler"
$srcDir = Join-Path $BuildDir "src"
New-Item -ItemType Directory -Force -Path $srcDir | Out-Null
Copy-Item $HandlerSrc -Destination (Join-Path $srcDir "index.ts")

Push-Location $BuildDir
try {
    & npx tsc src/index.ts --outDir . --target es2020 --module commonjs `
        --esModuleInterop --skipLibCheck --resolveJsonModule
    if ($LASTEXITCODE -ne 0) { throw "tsc failed" }
} finally {
    Pop-Location
}

Write-Host "[4/5] Creating zip $ZipPath"
# Don't ship source TS files or scratch — just compiled JS + node_modules
$itemsToZip = @(
    (Join-Path $BuildDir "index.js"),
    (Join-Path $BuildDir "node_modules"),
    (Join-Path $BuildDir "package.json")
)
if (Test-Path $ZipPath) { Remove-Item $ZipPath }
Compress-Archive -Path $itemsToZip -DestinationPath $ZipPath -CompressionLevel Optimal

$zipSize = (Get-Item $ZipPath).Length / 1MB
Write-Host ("    -> {0:N1} MB" -f $zipSize)

Write-Host "[5/5] Uploading to s3://$S3Bucket/$S3Key"
$awsRegionArg = if ($Region) { "--region", $Region } else { @() }
& aws s3 cp $ZipPath "s3://$S3Bucket/$S3Key" @awsRegionArg
if ($LASTEXITCODE -ne 0) { throw "aws s3 cp failed. Does the bucket exist in the right region?" }

if ($UpdateLambda) {
    Write-Host ""
    Write-Host "Updating Lambda function code: $FunctionName"
    & aws lambda update-function-code `
        --function-name $FunctionName `
        --s3-bucket $S3Bucket `
        --s3-key $S3Key `
        @awsRegionArg `
        --output text `
        --query 'LastModified' | Out-Null
    if ($LASTEXITCODE -ne 0) {
        Write-Warning "Lambda update failed. The zip is uploaded; you may need to update the function manually or deploy the stack."
    } else {
        Write-Host "Lambda updated. Next /generate request will run the new code."
    }
}

Write-Host ""
Write-Host "Done. When deploying InnovationSandbox-AILabBuilder.template, pass:"
Write-Host "  CodeS3Bucket = $S3Bucket"
Write-Host "  CodeS3Key    = $S3Key"
