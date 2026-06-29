/**
 * Lambda handler for Course management
 * 
 * Endpoints:
 * - GET /admin/courses - List all courses
 * - POST /admin/courses - Create course
 * - GET /admin/courses/{id} - Get course details
 * - PUT /admin/courses/{id} - Update course
 * - DELETE /admin/courses/{id} - Delete course
 * - POST /admin/courses/generate - AI generate course content
 */

import { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, DeleteCommand, ScanCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { BedrockRuntimeClient, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';
import { requireAdmin } from './auth-utils';

const client = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(client);
const bedrock = new BedrockRuntimeClient({ region: process.env.AWS_REGION || 'us-east-1' });

const COURSES_TABLE = process.env.COURSES_TABLE_NAME || 'SandboxCourses';

function response(statusCode: number, body: unknown): APIGatewayProxyResult {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    },
    body: JSON.stringify(body),
  };
}

interface Course {
  id: string;
  title: string;
  description: string;
  category: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  duration: string;
  modules: CourseModule[];
  tags: string[];
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  isPublished: boolean;
}

interface CourseModule {
  id: string;
  title: string;
  description: string;
  content: string;
  order: number;
  exercises?: Exercise[];
}

interface Exercise {
  id: string;
  title: string;
  description: string;
  type: 'code' | 'quiz' | 'project';
  content: string;
  solution?: string;
  /**
   * Optional completion grader. When type is 'script', the lab handler runs
   * `script` on the student's lab instance via SSM; exit code 0 means passed.
   */
  validation?: {
    type: 'script';
    script: string;
    points?: number;
    timeoutSeconds?: number;
  };
}

function generateId(): string {
  return `course-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

async function listCourses(): Promise<Course[]> {
  const result = await docClient.send(new ScanCommand({
    TableName: COURSES_TABLE,
  }));
  return (result.Items || []) as Course[];
}

async function getCourse(id: string): Promise<Course | null> {
  const result = await docClient.send(new GetCommand({
    TableName: COURSES_TABLE,
    Key: { id },
  }));
  return result.Item as Course | null;
}

async function createCourse(course: Omit<Course, 'id' | 'createdAt' | 'updatedAt'>): Promise<Course> {
  const now = new Date().toISOString();
  const newCourse: Course = {
    ...course,
    id: generateId(),
    createdAt: now,
    updatedAt: now,
  };

  await docClient.send(new PutCommand({
    TableName: COURSES_TABLE,
    Item: newCourse,
  }));

  return newCourse;
}

async function updateCourse(id: string, updates: Partial<Course>): Promise<Course | null> {
  const existing = await getCourse(id);
  if (!existing) return null;

  const updated: Course = {
    ...existing,
    ...updates,
    id, // Ensure ID doesn't change
    updatedAt: new Date().toISOString(),
  };

  await docClient.send(new PutCommand({
    TableName: COURSES_TABLE,
    Item: updated,
  }));

  return updated;
}

async function deleteCourse(id: string): Promise<boolean> {
  await docClient.send(new DeleteCommand({
    TableName: COURSES_TABLE,
    Key: { id },
  }));
  return true;
}


// Helper to extract balanced JSON from text
function extractJSON(text: string): object | null {
  // Remove markdown code blocks if present
  let cleaned = text.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();
  
  // Try direct parse first
  try {
    return JSON.parse(cleaned);
  } catch {
    // Continue with extraction
  }

  // Find the first { and try to find its matching }
  const start = cleaned.indexOf('{');
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = start; i < cleaned.length; i++) {
    const char = cleaned[i];

    if (escape) {
      escape = false;
      continue;
    }

    if (char === '\\') {
      escape = true;
      continue;
    }

    if (char === '"' && !escape) {
      inString = !inString;
      continue;
    }

    if (!inString) {
      if (char === '{') depth++;
      if (char === '}') {
        depth--;
        if (depth === 0) {
          const jsonStr = cleaned.substring(start, i + 1);
          try {
            return JSON.parse(jsonStr);
          } catch {
            return null;
          }
        }
      }
    }
  }

  return null;
}

// AI Course Generation
async function generateCourseContent(prompt: string, options: {
  category: string;
  difficulty: string;
  moduleCount?: number;
}): Promise<{ course: Partial<Course>; explanation: string }> {
  const moduleCount = Math.min(options.moduleCount || 3, 3);
  
  const systemPrompt = `You are a course creator. Return ONLY valid JSON. Keep content concise but include code examples.`;

  const userPrompt = `Create ${moduleCount} module ${options.difficulty} course: ${prompt}

JSON format (keep content under 300 chars per module):
{"title":"Title","description":"Desc","duration":"X hrs","tags":["t1"],"modules":[{"id":"m1","title":"Mod1","description":"Desc","order":1,"content":"Brief explanation.\\n\\nCode:\\nprint('hello')\\n\\nKey points...","exercises":[{"id":"e1","title":"Ex","type":"code","content":"Task","solution":"code"}]}],"explanation":"Summary"}

Category: ${options.category}. Include working code examples.`;

  try {
    const command = new InvokeModelCommand({
      modelId: 'anthropic.claude-3-haiku-20240307-v1:0',
      contentType: 'application/json',
      accept: 'application/json',
      body: JSON.stringify({
        anthropic_version: 'bedrock-2023-05-31',
        max_tokens: 8192,
        temperature: 0.3,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });

    const result = await bedrock.send(command);
    const responseBody = JSON.parse(new TextDecoder().decode(result.body));
    const content = responseBody.content[0].text;

    console.log('Bedrock raw response length:', content.length);

    // Extract JSON using balanced bracket matching
    const parsed = extractJSON(content) as {
      title?: string;
      description?: string;
      duration?: string;
      tags?: string[];
      modules?: CourseModule[];
      explanation?: string;
    } | null;

    if (!parsed) {
      console.error('Failed to extract JSON from:', content.substring(0, 500));
      throw new Error('Could not parse course content from AI response');
    }

    return {
      course: {
        title: parsed.title || 'Untitled Course',
        description: parsed.description || '',
        category: options.category,
        difficulty: options.difficulty as 'beginner' | 'intermediate' | 'advanced',
        duration: parsed.duration || 'TBD',
        modules: parsed.modules || [],
        tags: parsed.tags || [],
      },
      explanation: parsed.explanation || 'Course generated successfully',
    };
  } catch (error) {
    console.error('Course generation error:', error);
    throw new Error('Failed to generate course content');
  }
}

export async function handler(event: APIGatewayProxyEvent): Promise<APIGatewayProxyResult> {
  const path = event.path;
  const method = event.httpMethod;
  const pathParams = event.pathParameters;

  try {
    // All course management endpoints require admin access
    const authCheck = requireAdmin(event);
    if (!authCheck.authorized) {
      return response(403, { error: authCheck.error });
    }

    // GET /admin/courses - List all courses
    if (method === 'GET' && path === '/admin/courses') {
      const courses = await listCourses();
      return response(200, { courses });
    }

    // POST /admin/courses - Create course
    if (method === 'POST' && path === '/admin/courses') {
      const body = JSON.parse(event.body || '{}');
      
      if (!body.title) {
        return response(400, { error: 'title is required' });
      }

      const course = await createCourse({
        title: body.title,
        description: body.description || '',
        category: body.category || 'General',
        difficulty: body.difficulty || 'beginner',
        duration: body.duration || 'TBD',
        modules: body.modules || [],
        tags: body.tags || [],
        createdBy: body.createdBy || 'admin',
        isPublished: body.isPublished || false,
      });

      return response(201, { message: 'Course created', course });
    }

    // POST /admin/courses/generate - AI generate course
    if (method === 'POST' && path === '/admin/courses/generate') {
      const body = JSON.parse(event.body || '{}');
      
      if (!body.prompt) {
        return response(400, { error: 'prompt is required' });
      }

      const result = await generateCourseContent(body.prompt, {
        category: body.category || 'Programming',
        difficulty: body.difficulty || 'beginner',
        moduleCount: body.moduleCount,
      });

      return response(200, result);
    }

    // GET /admin/courses/{id} - Get course details
    if (method === 'GET' && pathParams?.id) {
      const course = await getCourse(pathParams.id);
      if (!course) {
        return response(404, { error: 'Course not found' });
      }
      return response(200, { course });
    }

    // PUT /admin/courses/{id} - Update course
    if (method === 'PUT' && pathParams?.id) {
      const body = JSON.parse(event.body || '{}');
      const course = await updateCourse(pathParams.id, body);
      if (!course) {
        return response(404, { error: 'Course not found' });
      }
      return response(200, { message: 'Course updated', course });
    }

    // DELETE /admin/courses/{id} - Delete course
    if (method === 'DELETE' && pathParams?.id) {
      await deleteCourse(pathParams.id);
      return response(200, { message: 'Course deleted' });
    }

    return response(404, { error: 'Not found' });

  } catch (error) {
    console.error('Course handler error:', error);
    return response(500, { error: error instanceof Error ? error.message : 'Internal server error' });
  }
}
