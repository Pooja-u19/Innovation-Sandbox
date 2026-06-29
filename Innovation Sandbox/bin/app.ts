#!/usr/bin/env node
/**
 * CDK App Entry Point
 * 
 * This is the main entry point for the CDK application.
 * Run with: npx cdk deploy
 */

import { createApp } from '../src/infrastructure';

// Create and synthesize the CDK app
createApp();
