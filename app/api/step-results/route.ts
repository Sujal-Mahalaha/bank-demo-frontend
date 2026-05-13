import { NextRequest, NextResponse } from 'next/server';
import { optionalAuth } from 'lyzr-architect';

import getStepResultModel from '@/models/StepResult';

const PUBLIC_USER_ID = 'public_user';

async function handler(req: NextRequest) {
  try {
    const Model = await getStepResultModel();

    if (req.method === 'GET') {
      const url = new URL(req.url);
      const sessionId = url.searchParams.get('session_id');
      const id = url.searchParams.get('id');
      if (id) {
        const doc = await Model.findById(id);
        if (!doc) return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 });
        return NextResponse.json({ success: true, data: doc });
      }
      const filter: any = {};
      if (sessionId) filter.session_id = sessionId;
      const docs = await Model.find(filter).sort({ step_number: 1 });
      return NextResponse.json({ success: true, data: docs });
    }

    if (req.method === 'POST') {
      const body = await req.json();
      const doc = await Model.create({ ...body, owner_user_id: PUBLIC_USER_ID });
      return NextResponse.json({ success: true, data: doc });
    }

    if (req.method === 'PUT') {
      const body = await req.json();
      const { id, ...update } = body;
      if (!id) return NextResponse.json({ success: false, error: 'id required' }, { status: 400 });
      const doc = await Model.findByIdAndUpdate(id, update, { new: true });
      return NextResponse.json({ success: true, data: doc });
    }

    if (req.method === 'DELETE') {
      const url = new URL(req.url);
      const id = url.searchParams.get('id');
      if (!id) return NextResponse.json({ success: false, error: 'id required' }, { status: 400 });
      await Model.findByIdAndDelete(id);
      return NextResponse.json({ success: true, data: { deleted: true } });
    }

    return NextResponse.json({ success: false, error: 'Method not allowed' }, { status: 405 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error?.message || 'Server error' }, { status: 500 });
  }
}

const wrappedHandler = optionalAuth(handler);

export const GET = wrappedHandler;
export const POST = wrappedHandler;
export const PUT = wrappedHandler;
export const DELETE = wrappedHandler;
