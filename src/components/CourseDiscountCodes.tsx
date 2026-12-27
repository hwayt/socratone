import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Percent, Tag, Trash2, Plus, Copy } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface DiscountCode {
  id: string;
  code: string;
  billing_interval: string;
  discount_type: string;
  discount_value: number;
  stripe_coupon_id: string | null;
  max_uses: number | null;
  use_count: number;
  is_active: boolean;
  expires_at: string | null;
  created_at: string;
}

interface CourseDiscountCodesProps {
  courseId: string;
}

export function CourseDiscountCodes({ courseId }: CourseDiscountCodesProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [discountCodes, setDiscountCodes] = useState<DiscountCode[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  
  // Form state
  const [code, setCode] = useState("");
  const [billingInterval, setBillingInterval] = useState<string>("both");
  const [discountType, setDiscountType] = useState<string>("percent");
  const [discountValue, setDiscountValue] = useState("");
  const [maxUses, setMaxUses] = useState("");
  const [expiresAt, setExpiresAt] = useState("");

  useEffect(() => {
    loadDiscountCodes();
  }, [courseId]);

  const loadDiscountCodes = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from("course_discount_codes")
        .select("*")
        .eq("course_id", courseId)
        .order("created_at", { ascending: false });

      if (error) throw error;
      setDiscountCodes(data || []);
    } catch (error) {
      console.error("Error loading discount codes:", error);
      toast.error("Failed to load discount codes");
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async () => {
    if (!code.trim()) {
      toast.error("Please enter a discount code");
      return;
    }
    if (!discountValue || parseFloat(discountValue) <= 0) {
      toast.error("Please enter a valid discount value");
      return;
    }
    if (discountType === "percent" && parseFloat(discountValue) > 100) {
      toast.error("Percentage cannot exceed 100%");
      return;
    }

    try {
      setSaving(true);

      // Create Stripe coupon first
      const { data: couponData, error: couponError } = await supabase.functions.invoke(
        "create-discount-coupon",
        {
          body: {
            courseId,
            code: code.toUpperCase(),
            discountType,
            discountValue: discountType === "percent" 
              ? parseFloat(discountValue) 
              : Math.round(parseFloat(discountValue) * 100), // Convert to cents
          },
        }
      );

      if (couponError) throw couponError;
      if (!couponData?.couponId) throw new Error("Failed to create Stripe coupon");

      // Save to database
      const { error } = await supabase.from("course_discount_codes").insert({
        course_id: courseId,
        code: code.toUpperCase(),
        billing_interval: billingInterval,
        discount_type: discountType,
        discount_value: discountType === "percent" 
          ? parseFloat(discountValue) 
          : Math.round(parseFloat(discountValue) * 100),
        stripe_coupon_id: couponData.couponId,
        max_uses: maxUses ? parseInt(maxUses) : null,
        expires_at: expiresAt || null,
      });

      if (error) throw error;

      toast.success("Discount code created!");
      setDialogOpen(false);
      resetForm();
      loadDiscountCodes();
    } catch (error: any) {
      console.error("Error creating discount code:", error);
      toast.error(error.message || "Failed to create discount code");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (id: string, isActive: boolean) => {
    try {
      const { error } = await supabase
        .from("course_discount_codes")
        .update({ is_active: isActive })
        .eq("id", id);

      if (error) throw error;

      setDiscountCodes(prev =>
        prev.map(c => c.id === id ? { ...c, is_active: isActive } : c)
      );
      toast.success(isActive ? "Code activated" : "Code deactivated");
    } catch (error) {
      console.error("Error updating discount code:", error);
      toast.error("Failed to update");
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this discount code?")) return;

    try {
      const { error } = await supabase
        .from("course_discount_codes")
        .delete()
        .eq("id", id);

      if (error) throw error;

      setDiscountCodes(prev => prev.filter(c => c.id !== id));
      toast.success("Discount code deleted");
    } catch (error) {
      console.error("Error deleting discount code:", error);
      toast.error("Failed to delete");
    }
  };

  const copyCode = (codeText: string) => {
    navigator.clipboard.writeText(codeText);
    toast.success("Code copied!");
  };

  const resetForm = () => {
    setCode("");
    setBillingInterval("both");
    setDiscountType("percent");
    setDiscountValue("");
    setMaxUses("");
    setExpiresAt("");
  };

  const formatDiscount = (type: string, value: number) => {
    if (type === "percent") {
      return `${value}% off`;
    }
    return `£${(value / 100).toFixed(2)} off`;
  };

  const formatInterval = (interval: string) => {
    switch (interval) {
      case "month": return "Monthly only";
      case "year": return "Annual only";
      default: return "All plans";
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Tag className="h-5 w-5 text-primary" />
            <CardTitle>Discount Codes</CardTitle>
          </div>
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogTrigger asChild>
              <Button size="sm">
                <Plus className="h-4 w-4 mr-2" />
                Add Code
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create Discount Code</DialogTitle>
                <DialogDescription>
                  Create a new discount code for this course
                </DialogDescription>
              </DialogHeader>
              
              <div className="space-y-4 py-4">
                <div className="space-y-2">
                  <Label htmlFor="code">Code</Label>
                  <Input
                    id="code"
                    placeholder="e.g. SAVE20"
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                  />
                </div>

                <div className="space-y-2">
                  <Label>Applies to</Label>
                  <Select value={billingInterval} onValueChange={setBillingInterval}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="both">All plans</SelectItem>
                      <SelectItem value="month">Monthly only</SelectItem>
                      <SelectItem value="year">Annual only</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Discount Type</Label>
                    <Select value={discountType} onValueChange={setDiscountType}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="percent">Percentage</SelectItem>
                        <SelectItem value="amount">Fixed Amount</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label>
                      {discountType === "percent" ? "Percentage Off" : "Amount Off (£)"}
                    </Label>
                    <div className="relative">
                      <Input
                        type="number"
                        placeholder={discountType === "percent" ? "20" : "5.00"}
                        value={discountValue}
                        onChange={(e) => setDiscountValue(e.target.value)}
                        min="0"
                        max={discountType === "percent" ? "100" : undefined}
                        step={discountType === "percent" ? "1" : "0.01"}
                      />
                      {discountType === "percent" && (
                        <Percent className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="maxUses">Max Uses (optional)</Label>
                    <Input
                      id="maxUses"
                      type="number"
                      placeholder="Unlimited"
                      value={maxUses}
                      onChange={(e) => setMaxUses(e.target.value)}
                      min="1"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="expiresAt">Expires (optional)</Label>
                    <Input
                      id="expiresAt"
                      type="date"
                      value={expiresAt}
                      onChange={(e) => setExpiresAt(e.target.value)}
                      min={new Date().toISOString().split('T')[0]}
                    />
                  </div>
                </div>
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setDialogOpen(false)}>
                  Cancel
                </Button>
                <Button onClick={handleCreate} disabled={saving}>
                  {saving && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                  Create Code
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
        <CardDescription>
          Create discount codes for monthly or annual subscriptions
        </CardDescription>
      </CardHeader>
      <CardContent>
        {discountCodes.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">
            No discount codes yet. Create one to offer discounts to subscribers.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Code</TableHead>
                <TableHead>Discount</TableHead>
                <TableHead>Applies To</TableHead>
                <TableHead>Usage</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {discountCodes.map((dc) => (
                <TableRow key={dc.id}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <code className="font-mono font-bold">{dc.code}</code>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6"
                        onClick={() => copyCode(dc.code)}
                      >
                        <Copy className="h-3 w-3" />
                      </Button>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">
                      {formatDiscount(dc.discount_type, dc.discount_value)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {formatInterval(dc.billing_interval)}
                  </TableCell>
                  <TableCell className="text-sm">
                    {dc.use_count} / {dc.max_uses ?? "∞"}
                  </TableCell>
                  <TableCell>
                    <Switch
                      checked={dc.is_active}
                      onCheckedChange={(checked) => handleToggleActive(dc.id, checked)}
                    />
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive"
                      onClick={() => handleDelete(dc.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}