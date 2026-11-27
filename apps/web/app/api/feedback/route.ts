import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@fivem-ai/db';

export const runtime = 'nodejs';

const VALID_CATEGORIES = new Set(['idea', 'bug', 'praise', 'other']);

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 2000) : '';
    if (!message) {
      return NextResponse.json({ error: 'Please write a short message before sending.' }, { status: 400 });
    }

    const category =
      typeof body.category === 'string' && VALID_CATEGORIES.has(body.category)
        ? body.category
        : 'idea';

    const rating =
      typeof body.rating === 'number' && Number.isInteger(body.rating) && body.rating >= 1 && body.rating <= 5
        ? body.rating
        : null;

    const path = typeof body.path === 'string' && body.path.trim() ? body.path.trim().slice(0, 300) : '/';
    const visitorId = typeof body.visitorId === 'string' ? body.visitorId.trim().slice(0, 80) : null;

    let userId: string | null = null;
    try {
      const session = await auth();
      userId = session.userId ?? null;
    } catch {
      userId = null;
    }

    const created = await prisma.userFeedback.create({
      data: {
        category,
        rating,
        message,
        path,
        visitorId,
        userId,
        metadata: {
          userAgent: (request.headers.get('user-agent') || '').slice(0, 250),
        },
      },
      select: { id: true, createdAt: true },
    });

    return NextResponse.json({ ok: true, id: created.id, createdAt: created.createdAt }, { status: 201 });
  } catch (error) {
    console.error('Failed to save feedback:', error);
    return NextResponse.json({ error: 'Could not submit feedback right now.' }, { status: 500 });
  }
}
