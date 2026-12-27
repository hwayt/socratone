import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Bot, Check, Loader2, Mic, Info, AlertTriangle } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";

type AIProvider = 'openai' | 'anthropic' | 'xai';
type VoiceProvider = 'openai_realtime' | 'xai_realtime';

interface ProviderConfig {
  id: AIProvider;
  name: string;
  description: string;
  secretKey?: string;
}

interface VoiceProviderConfig {
  id: VoiceProvider;
  name: string;
  description: string;
  secretKey: string;
}

const TEXT_PROVIDERS: ProviderConfig[] = [
  {
    id: 'openai',
    name: 'OpenAI (Default)',
    description: 'GPT-6 Luna',
    secretKey: 'OPENAI_API_KEY',
  },
  {
    id: 'anthropic',
    name: 'Anthropic (Claude)',
    description: 'Claude 3.5 Sonnet and other Claude models',
    secretKey: 'ANTHROPIC_API_KEY',
  },
  {
    id: 'xai',
    name: 'xAI (Grok)',
    description: 'Grok models from xAI',
    secretKey: 'XAI_API_KEY',
  },
];

const VOICE_PROVIDERS: VoiceProviderConfig[] = [
  {
    id: 'openai_realtime',
    name: 'OpenAI Realtime',
    description: 'GPT-Realtime 1.5 voice via WebRTC - low latency, high quality',
    secretKey: 'OPENAI_API_KEY',
  },
  {
    id: 'xai_realtime',
    name: 'xAI Grok Voice',
    description: 'Grok voice via server-side proxy - OpenAI-compatible realtime API',
    secretKey: 'XAI_API_KEY',
  },
];

interface AISettings {
  text_provider: AIProvider;
  voice_provider: VoiceProvider;
  openai_realtime_model: string;
  xai_realtime_model: string;
}

export function AIProviderSettings() {
  const [savedSettings, setSavedSettings] = useState<AISettings>({
    text_provider: 'openai',
    voice_provider: 'openai_realtime',
    openai_realtime_model: 'gpt-realtime-1.5',
    xai_realtime_model: 'grok-3',
  });
  const [pendingSettings, setPendingSettings] = useState<AISettings>({
    text_provider: 'openai',
    voice_provider: 'openai_realtime',
    openai_realtime_model: 'gpt-realtime-1.5',
    xai_realtime_model: 'grok-3',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [xaiKeyConfigured, setXaiKeyConfigured] = useState<boolean | null>(null);
  const [checkingKey, setCheckingKey] = useState(false);

  const hasChanges = 
    savedSettings.text_provider !== pendingSettings.text_provider ||
    savedSettings.voice_provider !== pendingSettings.voice_provider;

  // Check if xAI API key is configured when xAI voice is selected
  const xaiSelected = pendingSettings.voice_provider === 'xai_realtime';
  const canSave = !xaiSelected || xaiKeyConfigured === true;

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      // Load from platform_ai_settings table
      const { data, error } = await supabase
        .from("platform_ai_settings")
        .select("*")
        .eq("scope_type", "platform")
        .is("scope_id", null)
        .maybeSingle();

      if (error && error.code !== 'PGRST116') throw error;
      
      if (data) {
        const loadedSettings = {
          text_provider: data.text_provider as AIProvider,
          voice_provider: data.voice_provider as VoiceProvider,
          openai_realtime_model: data.openai_realtime_model,
          xai_realtime_model: data.xai_realtime_model,
        };
        setSavedSettings(loadedSettings);
        setPendingSettings(loadedSettings);
      }
    } catch (error) {
      console.error("Error loading AI settings:", error);
    } finally {
      setLoading(false);
    }
  };

  const updatePendingSettings = (newSettings: Partial<AISettings>) => {
    setPendingSettings(prev => ({ ...prev, ...newSettings }));
  };

  const saveSettings = async () => {
    setSaving(true);
    try {
      // Use update if we have existing settings, otherwise insert
      const { data: existing } = await supabase
        .from("platform_ai_settings")
        .select("id")
        .eq("scope_type", "platform")
        .is("scope_id", null)
        .maybeSingle();

      let error;
      if (existing) {
        const result = await supabase
          .from("platform_ai_settings")
          .update({
            text_provider: pendingSettings.text_provider,
            voice_provider: pendingSettings.voice_provider,
            openai_realtime_model: pendingSettings.openai_realtime_model,
            xai_realtime_model: pendingSettings.xai_realtime_model,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existing.id);
        error = result.error;
      } else {
        const result = await supabase
          .from("platform_ai_settings")
          .insert({
            scope_type: 'platform',
            scope_id: null,
            text_provider: pendingSettings.text_provider,
            voice_provider: pendingSettings.voice_provider,
            openai_realtime_model: pendingSettings.openai_realtime_model,
            xai_realtime_model: pendingSettings.xai_realtime_model,
          });
        error = result.error;
      }

      if (error) throw error;

      setSavedSettings(pendingSettings);
      toast.success("AI settings saved");
    } catch (error) {
      console.error("Error saving AI settings:", error);
      toast.error("Failed to save AI settings");
    } finally {
      setSaving(false);
    }
  };

  const discardChanges = () => {
    setPendingSettings(savedSettings);
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="py-8 text-center">
          <Loader2 className="h-6 w-6 animate-spin mx-auto text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Save/Discard Bar */}
      {hasChanges && (
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 p-4 bg-primary/10 border border-primary rounded-lg">
          <div className="flex-1">
            <p className="text-sm font-medium">You have unsaved changes</p>
            {xaiSelected && xaiKeyConfigured === false && (
              <p className="text-xs text-destructive mt-1">
                Cannot save: XAI_API_KEY is not configured in project secrets
              </p>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={discardChanges} disabled={saving}>
              Discard
            </Button>
            <Button size="sm" onClick={saveSettings} disabled={saving || !canSave}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Save Changes
            </Button>
          </div>
        </div>
      )}

      {/* Text Provider Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bot className="h-5 w-5" />
            Text AI Provider
          </CardTitle>
          <CardDescription>
            Choose which AI provider to use for the AI tutor text feedback and answer evaluation.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <Label>Active Text Provider</Label>
            <Select
              value={pendingSettings.text_provider}
              onValueChange={(value) => updatePendingSettings({ text_provider: value as AIProvider })}
              disabled={saving}
            >
              <SelectTrigger className="w-full max-w-md">
                <SelectValue placeholder="Select AI provider" />
              </SelectTrigger>
              <SelectContent>
                {TEXT_PROVIDERS.map((provider) => (
                  <SelectItem key={provider.id} value={provider.id}>
                    {provider.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-4">
            <h4 className="text-sm font-medium text-muted-foreground">Available Text Providers</h4>
            {TEXT_PROVIDERS.map((provider) => (
              <div
                key={provider.id}
                className={`p-4 rounded-lg border transition-colors ${
                  pendingSettings.text_provider === provider.id
                    ? 'border-primary bg-primary/5'
                    : 'border-border'
                }`}
              >
                <div className="flex items-start justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{provider.name}</span>
                      {savedSettings.text_provider === provider.id && (
                        <Badge variant="default" className="text-xs">
                          <Check className="h-3 w-3 mr-1" />
                          Active
                        </Badge>
                      )}
                      {pendingSettings.text_provider === provider.id && savedSettings.text_provider !== provider.id && (
                        <Badge variant="secondary" className="text-xs">
                          Pending
                        </Badge>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground">{provider.description}</p>
                    {provider.secretKey && (
                      <p className="text-xs text-muted-foreground mt-2">
                        Requires: <code className="bg-muted px-1 rounded">{provider.secretKey}</code>
                      </p>
                    )}
                  </div>
                  {pendingSettings.text_provider !== provider.id && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => updatePendingSettings({ text_provider: provider.id })}
                      disabled={saving}
                    >
                      Select
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Voice Provider Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Mic className="h-5 w-5" />
            Voice AI Provider
          </CardTitle>
          <CardDescription>
            Choose which AI provider to use for real-time voice tutoring.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <Alert>
            <Info className="h-4 w-4" />
            <AlertDescription>
              Text provider and voice provider are independent. You can use different providers for each.
            </AlertDescription>
          </Alert>

          {/* xAI API Key Warning */}
          {xaiSelected && xaiKeyConfigured === false && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>
                <strong>XAI_API_KEY is not configured.</strong> You must add the xAI API key to project secrets before you can use xAI voice.
              </AlertDescription>
            </Alert>
          )}

          {xaiSelected && checkingKey && (
            <Alert>
              <Loader2 className="h-4 w-4 animate-spin" />
              <AlertDescription>
                Checking xAI API key configuration...
              </AlertDescription>
            </Alert>
          )}

          <div className="space-y-2">
            <Label>Active Voice Provider</Label>
            <Select
              value={pendingSettings.voice_provider}
              onValueChange={(value) => updatePendingSettings({ voice_provider: value as VoiceProvider })}
              disabled={saving}
            >
              <SelectTrigger className="w-full max-w-md">
                <SelectValue placeholder="Select voice provider" />
              </SelectTrigger>
              <SelectContent>
                {VOICE_PROVIDERS.map((provider) => (
                  <SelectItem 
                    key={provider.id} 
                    value={provider.id}
                  >
                    <div className="flex items-center gap-2">
                      {provider.name}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-4">
            <h4 className="text-sm font-medium text-muted-foreground">Available Voice Providers</h4>
            {VOICE_PROVIDERS.map((provider) => (
              <div
                key={provider.id}
                className={`p-4 rounded-lg border transition-colors ${
                  pendingSettings.voice_provider === provider.id
                    ? 'border-primary bg-primary/5'
                    : 'border-border'
                }`}
              >
                <div className="flex items-start justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{provider.name}</span>
                      {savedSettings.voice_provider === provider.id && (
                        <Badge variant="default" className="text-xs">
                          <Check className="h-3 w-3 mr-1" />
                          Active
                        </Badge>
                      )}
                      {pendingSettings.voice_provider === provider.id && savedSettings.voice_provider !== provider.id && (
                        <Badge variant="secondary" className="text-xs">
                          Pending
                        </Badge>
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground">{provider.description}</p>
                    <p className="text-xs text-muted-foreground mt-2">
                      Requires: <code className="bg-muted px-1 rounded">{provider.secretKey}</code>
                    </p>
                  </div>
                  {pendingSettings.voice_provider !== provider.id && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => updatePendingSettings({ voice_provider: provider.id })}
                      disabled={saving}
                    >
                      Select
                    </Button>
                  )}
                </div>
              </div>
            ))}

            {/* Claude disabled notice */}
            <div className="p-4 rounded-lg border border-border bg-muted/30 opacity-60">
              <div className="flex items-start justify-between">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">Anthropic Claude</span>
                    <Badge variant="outline" className="text-xs text-muted-foreground">
                      Not available for realtime voice
                    </Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Claude does not currently offer a real-time voice API for developers.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-lg bg-muted/50 p-4 text-sm">
            <p className="text-muted-foreground">
              <strong>Note:</strong> Make sure you've added the API key for your chosen provider 
              in the project secrets before switching. Voice sessions will fail without the correct API key.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
