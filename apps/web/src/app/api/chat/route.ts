import { getDatabase, viewCart } from '@twiggy/core';
import { getAuthedWebUser, withEphemeralMcpToken } from '@/lib/auth';
import {
  createNewChatSession,
  getOrCreateChatSession,
  runGenieTurn,
  type GenieStreamEvent,
} from '@/lib/agent';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const user = await getAuthedWebUser(request);
  if (!user) {
    return Response.json({ code: 'UNAUTHORIZED', message: 'Authentication required.' }, { status: 401 });
  }

  const url = new URL(request.url);
  const sessionId = url.searchParams.get('sessionId') ?? undefined;
  const isNew = url.searchParams.get('new') === '1';

  const { db } = getDatabase();
  const cart = await viewCart(db, user);

  if (isNew) {
    const newId = await createNewChatSession(user.id);
    return Response.json({ sessionId: newId, messages: [], pending: null, cart });
  }

  const session = await getOrCreateChatSession(user.id, sessionId);
  return Response.json({
    sessionId: session.id,
    messages: session.messages,
    pending: session.pending,
    cart,
  });
}

export async function POST(request: Request) {
  const user = await getAuthedWebUser(request);
  if (!user) {
    return Response.json({ code: 'UNAUTHORIZED', message: 'Authentication required.' }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as {
    message?: string;
    sessionId?: string;
    action?: 'confirm' | 'cancel';
  } | null;

  if (!body || (typeof body.message !== 'string' && !body.action)) {
    return Response.json(
      { code: 'INVALID_INPUT', message: 'Provide a message or action.' },
      { status: 400 },
    );
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: GenieStreamEvent) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          // stream already closed
        }
      };

      try {
        await withEphemeralMcpToken(user.id, async (mcpToken) => {
          await runGenieTurn({
            user,
            mcpToken,
            sessionId: body.sessionId,
            message: body.message ?? '',
            action: body.action,
            onEvent: send,
          });
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Something went wrong.';
        console.error('Chat route error:', msg);
        send({ type: 'error', message: msg });
        send({ type: 'done' });
      } finally {
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
