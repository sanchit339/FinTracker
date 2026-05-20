import React, { useState } from 'react';
import './Login.css';

interface LoginProps {
    onLogin: (token: string) => void;
}

function Login({ onLogin }: LoginProps) {
    const [isRegister, setIsRegister] = useState(false);
    const [formData, setFormData] = useState({
        username: '',
        email: '',
        password: ''
    });
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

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
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(body)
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
        setFormData({
            ...formData,
            [e.target.name]: e.target.value
        });
    };

    return (
        <div className="login-page">
            <div className="personal-use-toast">
                <span className="toast-icon">ℹ️</span>
                <div className="toast-content">
                    <strong>Personal Use Only</strong>
                    <p>This app is built specifically for my needs. You don't need to sign up here—just fork the repo, customize it for yourself, and host your own instance!</p>
                </div>
            </div>

            <div className="login-container">
                <div className="login-card">
                    <div className="login-header">
                        <h1>
                            <span className="logo-icon">💰</span>
                            FinTrack
                        </h1>
                        <p className="text-secondary">
                            {isRegister
                                ? 'Create your account to start tracking finances'
                                : 'Welcome back! Sign in to your account'}
                        </p>
                    </div>

                    {error && (
                        <div className="error-alert">
                            {error}
                        </div>
                    )}

                    <form onSubmit={handleSubmit} className="login-form">
                        <div className="input-group">
                            <label htmlFor="username">Username</label>
                            <input
                                type="text"
                                id="username"
                                name="username"
                                value={formData.username}
                                onChange={handleChange}
                                required
                                placeholder="Enter username"
                            />
                        </div>

                        {isRegister && (
                            <div className="input-group">
                                <label htmlFor="email">Email</label>
                                <input
                                    type="email"
                                    id="email"
                                    name="email"
                                    value={formData.email}
                                    onChange={handleChange}
                                    required
                                    placeholder="you@example.com"
                                />
                            </div>
                        )}

                        <div className="input-group">
                            <label htmlFor="password">Password</label>
                            <input
                                type="password"
                                id="password"
                                name="password"
                                value={formData.password}
                                onChange={handleChange}
                                required
                                placeholder="Enter password"
                                minLength={8}
                            />
                        </div>

                        <button
                            type="submit"
                            className="btn btn-primary w-full"
                            disabled={loading}
                        >
                            {loading ? (
                                <div className="spinner"></div>
                            ) : (
                                isRegister ? 'Create Account' : 'Sign In'
                            )}
                        </button>
                    </form>

                    <div className="login-footer">
                        <button
                            type="button"
                            className="btn btn-ghost"
                            onClick={() => {
                                setIsRegister(!isRegister);
                                setError('');
                            }}
                        >
                            {isRegister
                                ? 'Already have an account? Sign in'
                                : "Don't have an account? Create one"}
                        </button>
                    </div>

                    <div className="demo-info">
                        <p className="text-sm text-muted">Demo credentials:</p>
                        <code>demo / demo1234</code>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default Login;
