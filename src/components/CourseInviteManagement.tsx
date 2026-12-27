import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Link2, Mail, Copy, Trash2, RefreshCw, Users, Plus } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

interface CourseInviteManagementProps {
  courseId: string;
  courseName: string;
}

interface InviteCode {
  id: string;
  code: string;
  created_at: string;
  expires_at: string | null;
  max_uses: number | null;
  use_count: number;
  is_active: boolean;
}

interface EmailInvite {
  id: string;
  email: string;
  created_at: string;
  expires_at: string;
  status: string;
  token: string;
}

export const CourseInviteManagement = ({ courseId, courseName }: CourseInviteManagementProps) => {
  const [inviteCodes, setInviteCodes] = useState<InviteCode[]>([]);
  const [emailInvites, setEmailInvites] = useState<EmailInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [creatingCode, setCreatingCode] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [userName, setUserName] = useState("");

  useEffect(() => {
    loadInvites();
    loadUserName();
  }, [courseId]);

  const loadUserName = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("name")
        .eq("id", user.id)
        .maybeSingle();
      if (profile) {
        setUserName(profile.name);
      }
    }
  };

  const loadInvites = async () => {
    try {
      const [codesResult, emailsResult] = await Promise.all([
        supabase
          .from("course_invite_codes")
          .select("*")
          .eq("course_id", courseId)
          .order("created_at", { ascending: false }),
        supabase
          .from("course_email_invites")
          .select("*")
          .eq("course_id", courseId)
          .order("created_at", { ascending: false })
      ]);

      if (codesResult.error) throw codesResult.error;
      if (emailsResult.error) throw emailsResult.error;

      setInviteCodes(codesResult.data || []);
      setEmailInvites(emailsResult.data || []);
    } catch (error) {
      console.error("Error loading invites:", error);
      toast.error("Failed to load invites");
    } finally {
      setLoading(false);
    }
  };

  // Invite codes are access credentials, so they come from the browser's cryptographic random source,
  // not Math.random() (which is predictable). The alphabet has exactly 32 characters, so masking each
  // random byte with 31 picks every character with equal probability (no modulo bias).
  const generateCode = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => chars[b & 31]).join('');
  };

  const handleCreateCode = async () => {
    setCreatingCode(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated");

      const code = generateCode();

      const { error } = await supabase
        .from("course_invite_codes")
        .insert({
          course_id: courseId,
          code,
          created_by: user.id,
        });

      if (error) throw error;

      toast.success("Invite code created!");
      loadInvites();
    } catch (error: any) {
      console.error("Error creating code:", error);
      toast.error(error.message || "Failed to create invite code");
    } finally {
      setCreatingCode(false);
    }
  };

  const handleSendEmailInvite = async () => {
    if (!inviteEmail.trim()) {
      toast.error("Please enter an email address");
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(inviteEmail)) {
      toast.error("Please enter a valid email address");
      return;
    }

    setSendingEmail(true);
    try {
      const { data, error } = await supabase.functions.invoke("send-course-invite", {
        body: {
          email: inviteEmail.trim().toLowerCase(),
          courseId,
          courseName,
          inviterName: userName || "A course admin",
        }
      });

      if (error) throw error;

      toast.success(`Invitation sent to ${inviteEmail}`);
      setInviteEmail("");
      loadInvites();
    } catch (error: any) {
      console.error("Error sending invite:", error);
      toast.error(error.message || "Failed to send invitation");
    } finally {
      setSendingEmail(false);
    }
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    toast.success("Code copied to clipboard");
  };

  const handleCopyLink = (code: string) => {
    const link = `${window.location.origin}/courses?code=${code}`;
    navigator.clipboard.writeText(link);
    toast.success("Invite link copied to clipboard");
  };

  const handleDeleteCode = async (id: string) => {
    try {
      const { error } = await supabase
        .from("course_invite_codes")
        .delete()
        .eq("id", id);

      if (error) throw error;

      toast.success("Invite code deleted");
      loadInvites();
    } catch (error) {
      console.error("Error deleting code:", error);
      toast.error("Failed to delete invite code");
    }
  };

  const handleToggleCode = async (id: string, isActive: boolean) => {
    try {
      const { error } = await supabase
        .from("course_invite_codes")
        .update({ is_active: !isActive })
        .eq("id", id);

      if (error) throw error;

      toast.success(isActive ? "Code disabled" : "Code enabled");
      loadInvites();
    } catch (error) {
      console.error("Error toggling code:", error);
      toast.error("Failed to update invite code");
    }
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="py-8 text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-primary" />
          <CardTitle>Invite Students</CardTitle>
        </div>
        <CardDescription>
          Add students via invite code or email invitation
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Invite Codes Section */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Link2 className="h-4 w-4" />
              <h3 className="font-medium">Invite Codes</h3>
            </div>
            <Button size="sm" onClick={handleCreateCode} disabled={creatingCode}>
              <Plus className="h-4 w-4 mr-1" />
              {creatingCode ? "Creating..." : "New Code"}
            </Button>
          </div>

          {inviteCodes.length > 0 ? (
            <div className="space-y-2">
              {inviteCodes.map((code) => (
                <div
                  key={code.id}
                  className="flex items-center justify-between p-3 rounded-lg border bg-muted/30"
                >
                  <div className="flex items-center gap-3">
                    <code className="text-lg font-mono font-bold tracking-wider">
                      {code.code}
                    </code>
                    <Badge variant={code.is_active ? "default" : "secondary"}>
                      {code.is_active ? "Active" : "Disabled"}
                    </Badge>
                    <span className="text-sm text-muted-foreground">
                      {code.use_count} uses
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleCopyCode(code.code)}
                      title="Copy code"
                    >
                      <Copy className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleCopyLink(code.code)}
                      title="Copy invite link"
                    >
                      <Link2 className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleToggleCode(code.id, code.is_active)}
                      title={code.is_active ? "Disable" : "Enable"}
                    >
                      <RefreshCw className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleDeleteCode(code.id)}
                      title="Delete"
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground text-center py-4">
              No invite codes yet. Create one to share with students.
            </p>
          )}
        </div>

        {/* Email Invites Section */}
        <div className="space-y-4 pt-4 border-t">
          <div className="flex items-center gap-2">
            <Mail className="h-4 w-4" />
            <h3 className="font-medium">Email Invitations</h3>
          </div>

          <div className="flex gap-2">
            <div className="flex-1">
              <Input
                type="email"
                placeholder="student@example.com"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleSendEmailInvite()}
              />
            </div>
            <Button onClick={handleSendEmailInvite} disabled={sendingEmail}>
              <Mail className="h-4 w-4 mr-2" />
              {sendingEmail ? "Sending..." : "Send Invite"}
            </Button>
          </div>

          {emailInvites.length > 0 && (
            <div className="space-y-2">
              {emailInvites.map((invite) => (
                <div
                  key={invite.id}
                  className="flex items-center justify-between p-3 rounded-lg border bg-muted/30"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-medium">{invite.email}</span>
                    <Badge
                      variant={
                        invite.status === "accepted"
                          ? "default"
                          : invite.status === "pending"
                          ? "secondary"
                          : "destructive"
                      }
                    >
                      {invite.status}
                    </Badge>
                    <span className="text-sm text-muted-foreground">
                      {formatDistanceToNow(new Date(invite.created_at), { addSuffix: true })}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
};
