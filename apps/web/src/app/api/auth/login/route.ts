import { NextRequest, NextResponse } from 'next/server';
import { verifySameOriginCsrf } from '@/lib/security';

export async function POST(request: NextRequest) {
  const csrf = verifySameOriginCsrf(request);

  if (!csrf.ok) {
    return NextResponse.json(
      { message: csrf.reason },
      { status: 403 },
    );
  }

  try {
    const body = await request.json();
    const { email, password } = body;

    if (!email || !password) {
      return NextResponse.json(
        { message: 'Email and password are required.' },
        { status: 400 },
      );
    }

    // Server-only API base URL (not exposed via NEXT_PUBLIC_)
    const apiUrl = process.env.API_URL || 'http://localhost:4000';

    const apiRes = await fetch(`${apiUrl}/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email, password }),
    });

    const data = await apiRes.json();

    if (!apiRes.ok) {
      return NextResponse.json(
        { message: data.message || 'Invalid email or password.' },
        { status: apiRes.status },
      );
    }

    const { accessToken, user } = data;

    const response = NextResponse.json({
      success: true,
      user,
    });

    // Store JWT strictly in an httpOnly cookie
    response.cookies.set({
      name: 'startexel_session',
      value: accessToken,
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 2, // 2 hours
    });

    return response;
  } catch (error: any) {
    return NextResponse.json(
      { message: error?.message || 'Failed to connect to authentication service.' },
      { status: 500 },
    );
  }
}
