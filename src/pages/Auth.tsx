import { useState, useEffect, useCallback } from "react";
import { useNavigate, Link, useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { toast } from "sonner";
import { Mail, ArrowLeft, Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import { InputOTP, InputOTPGroup, InputOTPSlot, InputOTPSeparator } from "@/components/ui/input-otp";
import logo from "@/assets/logo.png";
import { Footer } from "@/components/Footer";

type AuthStep = "email" | "code" | "success";

const SESSION_TOKEN_KEY = "socratone_session_token";

// Where the sign-up link came from (?src=). Sent with the code check and saved only if this creates
// a new account. Nothing is stored in the browser. Must match verify-otp/signup-source.ts.
const SIGNUP_SOURCES = ["demo", "landing", "course", "invite", "other"];

const Auth = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const srcParam = searchParams.get("src")?.toLowerCase() ?? "";
  const signupSource = SIGNUP_SOURCES.includes(srcParam) ? srcParam : undefined;
  const [step, setStep] = useState<AuthStep>("email");
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [isNewUser, setIsNewUser] = useState(false);
  const [needsName, setNeedsName] = useState(false);
  const [loggedOutOtherDevice, setLoggedOutOtherDevice] = useState(false);
  const [previousDevice, setPreviousDevice] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(0);

  useEffect(() => {
    // Check if user is already logged in
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        navigate("/dashboard");
      }
    });

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" && session) {
        navigate("/dashboard");
      }
    });

    return () => subscription.unsubscribe();
  }, [navigate]);

  // Countdown timer for resend
  useEffect(() => {
    if (countdown > 0) {
      const timer = setTimeout(() => setCountdown(countdown - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [countdown]);

  const handleSendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      toast.error("Please enter your email address");
      return;
    }

    setLoading(true);

    try {
      const response = await supabase.functions.invoke("send-otp", {
        body: { email: email.trim(), name: name.trim() || undefined },
      });

      if (response.error) {
        throw new Error(response.error.message || "Failed to send code");
      }

      if (response.data?.error) {
        throw new Error(response.data.error);
      }

      // Check if this is a new user (needs to enter name)
      const isNewUserSignup = response.data?.isNewUser === true;
      setNeedsName(isNewUserSignup);
      
      setStep("code");
      setCountdown(60); // 60 second cooldown before resend
      toast.success("Check your email for the login code");
    } catch (error: any) {
      console.error("Send OTP error:", error);
      toast.error(error.message || "Failed to send code. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyCode = useCallback(async (codeValue: string) => {
    if (codeValue.length !== 6) return;
    
    // Require name for new users
    if (needsName && !name.trim()) {
      toast.error("Please enter your name to create your account");
      return;
    }

    setLoading(true);

    try {
      const response = await supabase.functions.invoke("verify-otp", {
        body: { 
          email: email.trim(), 
          code: codeValue,
          name: name.trim() || undefined,
          signupSource,
        },
      });

      if (response.error) {
        throw new Error(response.error.message || "Failed to verify code");
      }

      if (response.data?.error) {
        throw new Error(response.data.error);
      }

      const { isNewUser: newUser, sessionToken, loggedOutOtherDevice: loggedOut, previousDevice: prevDevice, authToken } = response.data;
      
      // Store session token
      if (sessionToken) {
        localStorage.setItem(SESSION_TOKEN_KEY, sessionToken);
      }

      setIsNewUser(newUser);
      setLoggedOutOtherDevice(loggedOut);
      setPreviousDevice(prevDevice);
      setStep("success");

      // Use the auth token to verify and sign in directly
      if (authToken) {
        const { error: verifyError } = await supabase.auth.verifyOtp({
          token_hash: authToken,
          type: "magiclink",
        });

        if (verifyError) {
          console.error("Auth verification failed:", verifyError);
          toast.error("Sign in failed. Please try again.");
          setStep("email");
          setCode("");
          return;
        }

        // Success - navigate to dashboard
        toast.success(newUser ? "Welcome to Socratone!" : "Welcome back!");
        navigate("/dashboard");
      } else {
        // Fallback - should not happen
        console.error("No auth token received");
        toast.error("Sign in failed. Please try again.");
        setStep("email");
        setCode("");
      }

    } catch (error: any) {
      console.error("Verify OTP error:", error);
      toast.error(error.message || "Invalid code. Please try again.");
      setCode("");
    } finally {
      setLoading(false);
    }
  }, [email, name, needsName, navigate, signupSource]);

  // Auto-submit when code is complete (only if name is provided for new users)
  useEffect(() => {
    if (code.length === 6 && step === "code") {
      if (needsName && !name.trim()) {
        // Don't auto-submit, wait for name
        return;
      }
      handleVerifyCode(code);
    }
  }, [code, step, needsName, name, handleVerifyCode]);

  const handleResendCode = async () => {
    if (countdown > 0) return;
    
    setLoading(true);
    try {
      const response = await supabase.functions.invoke("send-otp", {
        body: { email: email.trim() },
      });

      if (response.error || response.data?.error) {
        throw new Error(response.data?.error || response.error?.message);
      }

      setCountdown(60);
      setCode("");
      toast.success("New code sent to your email");
    } catch (error: any) {
      toast.error(error.message || "Failed to resend code");
    } finally {
      setLoading(false);
    }
  };

  const handleBack = () => {
    setStep("email");
    setCode("");
    setNeedsName(false);
    setName("");
  };

  return (
    <div className="min-h-screen flex flex-col">
      <div className="flex-1 flex items-center justify-center bg-gradient-to-br from-background to-secondary p-4">
        <Card className="w-full max-w-md">
          <CardHeader className="space-y-1 text-center">
            <Link to="/" className="flex justify-center mb-4">
              <img src={logo} alt="Socratone" className="h-10 w-10" />
            </Link>
            
            {step === "email" && (
              <>
                <CardTitle className="text-2xl font-bold">Sign in or create account</CardTitle>
                <CardDescription>
                  Enter your email and we'll send you a code — no password needed.
                </CardDescription>
              </>
            )}

            {step === "code" && (
              <>
                <CardTitle className="text-2xl font-bold">Check your email</CardTitle>
                <CardDescription>
                  Enter the 6-digit code we sent to <strong>{email}</strong>
                </CardDescription>
              </>
            )}

            {step === "success" && (
              <>
                <div className="flex justify-center mb-2">
                  <CheckCircle2 className="h-12 w-12 text-green-500" />
                </div>
                <CardTitle className="text-2xl font-bold">You're in!</CardTitle>
                <CardDescription>
                  {isNewUser ? "Welcome to Socratone" : "Welcome back"}
                </CardDescription>
              </>
            )}
          </CardHeader>

          <CardContent>
            {step === "email" && (
              <form onSubmit={handleSendCode} className="space-y-4">

                <div className="space-y-2">
                  <Label htmlFor="email">Email address</Label>
                  <Input
                    id="email"
                    type="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    disabled={loading}
                    autoFocus
                  />
                </div>

                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Sending code...
                    </>
                  ) : (
                    <>
                      <Mail className="mr-2 h-4 w-4" />
                      Send login code
                    </>
                  )}
                </Button>

                <p className="text-xs text-center text-muted-foreground">
                  See our{" "}
                  <Link to="/privacy" className="underline hover:text-foreground">privacy notice</Link>{" "}
                  for how we use your data.
                </p>
              </form>
            )}

            {step === "code" && (
              <div className="space-y-6">
                <button
                  type="button"
                  onClick={handleBack}
                  className="flex items-center text-sm text-muted-foreground hover:text-foreground transition-colors"
                  disabled={loading}
                >
                  <ArrowLeft className="mr-1 h-4 w-4" />
                  Use a different email
                </button>

                <div className="flex justify-center">
                  <InputOTP
                    value={code}
                    onChange={setCode}
                    maxLength={6}
                    disabled={loading}
                    autoFocus
                  >
                    <InputOTPGroup>
                      <InputOTPSlot index={0} />
                      <InputOTPSlot index={1} />
                      <InputOTPSlot index={2} />
                    </InputOTPGroup>
                    <InputOTPSeparator />
                    <InputOTPGroup>
                      <InputOTPSlot index={3} />
                      <InputOTPSlot index={4} />
                      <InputOTPSlot index={5} />
                    </InputOTPGroup>
                  </InputOTP>
                </div>

                {/* Name field for new users */}
                {needsName && (
                  <div className="space-y-2">
                    <Label htmlFor="name">Your name</Label>
                    <Input
                      id="name"
                      type="text"
                      placeholder="John Smith"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      disabled={loading}
                    />
                    <p className="text-xs text-muted-foreground">
                      We'll use this to personalize your experience
                    </p>
                  </div>
                )}

                {/* Manual submit button when name is needed */}
                {needsName && code.length === 6 && (
                  <Button 
                    onClick={() => handleVerifyCode(code)} 
                    className="w-full"
                    disabled={loading || !name.trim()}
                  >
                    {loading ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Signing in...
                      </>
                    ) : (
                      "Create account"
                    )}
                  </Button>
                )}

                {loading && !needsName && (
                  <div className="flex justify-center">
                    <Loader2 className="h-6 w-6 animate-spin text-primary" />
                  </div>
                )}

                <div className="text-center">
                  <p className="text-sm text-muted-foreground mb-2">
                    Didn't receive the code?
                  </p>
                  <Button
                    type="button"
                    variant="link"
                    onClick={handleResendCode}
                    disabled={countdown > 0 || loading}
                    className="p-0 h-auto"
                  >
                    {countdown > 0 ? `Resend in ${countdown}s` : "Resend code"}
                  </Button>
                </div>

                <Alert variant="default" className="bg-muted/50">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription className="text-sm">
                    The code expires in 10 minutes. Check your spam folder if you don't see it.
                  </AlertDescription>
                </Alert>
              </div>
            )}

            {step === "success" && (
              <div className="space-y-4">
                {loggedOutOtherDevice && previousDevice && (
                  <Alert className="bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800">
                    <AlertCircle className="h-4 w-4 text-amber-600" />
                    <AlertDescription className="text-sm text-amber-800 dark:text-amber-200">
                      You've been signed out from your {previousDevice} to keep your account secure.
                    </AlertDescription>
                  </Alert>
                )}
                
                <div className="flex justify-center">
                  <Loader2 className="h-6 w-6 animate-spin text-primary" />
                </div>
                <p className="text-center text-sm text-muted-foreground">
                  Taking you to your dashboard...
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
      
      <Footer />
    </div>
  );
};

export default Auth;
