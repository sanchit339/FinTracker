import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Loader2, ShieldCheck, Wallet } from '@/components/icons/lucide-compat';
import { CloudShader } from '@/components/ui/cloud-shader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

interface LoginProps {
  onLogin: (token: string) => void;
}

function Login({ onLogin }: LoginProps) {
  const [searchParams] = useSearchParams();
  const [isRegister, setIsRegister] = useState(searchParams.get('mode') === 'register');
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (searchParams.get('mode') === 'register') {
      setIsRegister(true);
    }
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const endpoint = isRegister ? '/api/auth/register' : '/api/auth/login';
      const body = isRegister
        ? formData
        : { username: formData.username, password: formData.password };

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Authentication failed');
      }

      onLogin(data.token);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData((prev) => ({
      ...prev,
      [e.target.name]: e.target.value,
    }));
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-background">
      {/* Left Brand Panel (Desktop) */}
      <div className="relative hidden lg:flex min-h-screen flex-col justify-between overflow-hidden p-10 text-white">
        <CloudShader
              className="absolute inset-0 h-full w-full"
              skyTopColor="#00a44e"
              skyBottomColor="#7ecf94"
              cloudColor="#e8f8ee"
            />
        <div className="relative z-10 flex h-full w-full flex-col justify-between">
          <div className="flex items-center justify-between">
            <Link to="/" className="flex items-center gap-2.5 font-semibold text-white">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/90 text-brand shadow-sm">
                <Wallet className="h-4 w-4" />
              </span>
              <span className="drop-shadow-sm">FinTrack</span>
            </Link>
          </div>

          <div className="max-w-md space-y-4">
            <h2 className="text-3xl font-bold tracking-tight text-white drop-shadow-md">
              Your bank alerts, structured automatically.
            </h2>
            <p className="text-sm text-white/95 leading-relaxed drop-shadow-sm">
              Connect Gmail once to track HDFC Bank &amp; AU Bank transactions, categorize
              spends, and inspect monthly cash flow.
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs text-white/90 drop-shadow-sm">
            <ShieldCheck className="h-4 w-4 text-white" />
            <span>Read-only Gmail access · Personal finance ledger</span>
          </div>
        </div>
      </div>

      {/* Right Auth Form */}
      <div className="flex flex-col justify-center px-4 py-10 sm:px-8">
        <div className="mx-auto w-full max-w-md space-y-6">
          <div className="flex items-center justify-between">
            <Button asChild variant="ghost" size="sm" className="-ml-2 text-muted-foreground">
              <Link to="/">
                <ArrowLeft className="h-4 w-4" />
                Back to Home
              </Link>
            </Button>
            <div className="flex lg:hidden items-center gap-2 font-semibold text-sm">
              <Wallet className="h-4 w-4" />
              <span>FinTrack</span>
            </div>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-2xl">
                {isRegister ? 'Create your account' : 'Welcome back'}
              </CardTitle>
              <CardDescription>
                {isRegister
                  ? 'Set up your personal ledger instance'
                  : 'Sign in to access your financial dashboard'}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <Tabs
                value={isRegister ? 'register' : 'login'}
                onValueChange={(v) => {
                  setIsRegister(v === 'register');
                  setError('');
                }}
              >
                <TabsList aria-label="Account access" className="grid w-full grid-cols-2">
                  <TabsTrigger value="login" id="auth-login" aria-controls="auth-panel" className="data-[state=inactive]:text-foreground/75 dark:data-[state=inactive]:text-muted-foreground">Sign In</TabsTrigger>
                  <TabsTrigger value="register" id="auth-register" aria-controls="auth-panel" className="data-[state=inactive]:text-foreground/75 dark:data-[state=inactive]:text-muted-foreground">Create Account</TabsTrigger>
                </TabsList>
              </Tabs>

              {error && (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}

              <div role="tabpanel" id="auth-panel" aria-labelledby={isRegister ? 'auth-register' : 'auth-login'}>
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="username">Username</Label>
                    <Input
                      id="username"
                      name="username"
                      type="text"
                      value={formData.username}
                      onChange={handleChange}
                      placeholder="Enter your username"
                      autoComplete="username"
                      required
                    />
                  </div>

                  {isRegister && (
                    <div className="space-y-2">
                      <Label htmlFor="email">Email</Label>
                      <Input
                        id="email"
                        name="email"
                        type="email"
                        value={formData.email}
                        onChange={handleChange}
                        placeholder="you@example.com"
                        autoComplete="email"
                        required
                      />
                    </div>
                  )}

                  <div className="space-y-2">
                    <Label htmlFor="password">Password</Label>
                    <Input
                      id="password"
                      name="password"
                      type="password"
                      value={formData.password}
                      onChange={handleChange}
                      placeholder="••••••••"
                      autoComplete={isRegister ? 'new-password' : 'current-password'}
                      required
                    />
                  </div>

                  <Button type="submit" className="w-full" size="lg" disabled={loading}>
                    {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                    {loading
                      ? isRegister
                        ? 'Creating account...'
                        : 'Signing in...'
                      : isRegister
                      ? 'Create Account'
                      : 'Sign In'}
                  </Button>
                </form>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default Login;
