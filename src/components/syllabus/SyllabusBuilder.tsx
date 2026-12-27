import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { Plus, GripVertical, Trash2, Edit2, Save, X, AlertTriangle, BookOpen, Link2 } from "lucide-react";
import RichTextEditorCompact from "@/components/RichTextEditorCompact";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { SyllabusQuestionSelector } from "./SyllabusQuestionSelector";

interface SyllabusSection {
  id: string;
  course_id: string;
  title: string;
  description: string | null;
  order_index: number;
  is_active: boolean;
}

interface SyllabusItem {
  id: string;
  course_id: string;
  section_id: string | null;
  title: string;
  description: string;
  why_important: string;
  order_index: number;
  difficulty: 'intro' | 'core' | 'stretch' | null;
  is_active: boolean;
  question_count?: number;
}

interface SyllabusBuilderProps {
  courseId: string;
}

export const SyllabusBuilder = ({ courseId }: SyllabusBuilderProps) => {
  const [loading, setLoading] = useState(true);
  const [sections, setSections] = useState<SyllabusSection[]>([]);
  const [items, setItems] = useState<SyllabusItem[]>([]);
  const [editingSection, setEditingSection] = useState<string | null>(null);
  const [editingItem, setEditingItem] = useState<string | null>(null);
  const [newSectionTitle, setNewSectionTitle] = useState("");
  const [newSectionDescription, setNewSectionDescription] = useState("");
  
  // New item form state
  const [newItemSectionId, setNewItemSectionId] = useState<string | null>(null);
  const [newItemTitle, setNewItemTitle] = useState("");
  const [newItemDescription, setNewItemDescription] = useState("");
  const [newItemWhyImportant, setNewItemWhyImportant] = useState("");
  const [newItemDifficulty, setNewItemDifficulty] = useState<string>("");
  const [showNewItemForm, setShowNewItemForm] = useState(false);

  useEffect(() => {
    loadData();
  }, [courseId]);

  const loadData = async () => {
    try {
      // Load sections
      const { data: sectionsData, error: sectionsError } = await supabase
        .from("syllabus_sections")
        .select("*")
        .eq("course_id", courseId)
        .order("order_index");

      if (sectionsError) throw sectionsError;
      setSections(sectionsData || []);

      // Load items with question count
      const { data: itemsData, error: itemsError } = await supabase
        .from("syllabus_items")
        .select("*")
        .eq("course_id", courseId)
        .order("order_index");

      if (itemsError) throw itemsError;

      // Get question counts for each item
      const itemIds = (itemsData || []).map(i => i.id);
      const { data: mappings } = await supabase
        .from("question_syllabus_map")
        .select("syllabus_item_id")
        .in("syllabus_item_id", itemIds);

      const countMap = new Map<string, number>();
      (mappings || []).forEach(m => {
        countMap.set(m.syllabus_item_id, (countMap.get(m.syllabus_item_id) || 0) + 1);
      });

      const itemsWithCounts = (itemsData || []).map(item => ({
        ...item,
        difficulty: item.difficulty as 'intro' | 'core' | 'stretch' | null,
        question_count: countMap.get(item.id) || 0
      }));

      setItems(itemsWithCounts);
    } catch (error) {
      console.error("Error loading syllabus data:", error);
      toast.error("Failed to load syllabus");
    } finally {
      setLoading(false);
    }
  };

  const handleAddSection = async () => {
    if (!newSectionTitle.trim()) {
      toast.error("Section title is required");
      return;
    }

    try {
      const maxOrder = sections.length > 0 ? Math.max(...sections.map(s => s.order_index)) : -1;
      
      const { error } = await supabase
        .from("syllabus_sections")
        .insert({
          course_id: courseId,
          title: newSectionTitle.trim(),
          description: newSectionDescription.trim() || null,
          order_index: maxOrder + 1
        });

      if (error) throw error;
      
      toast.success("Section added");
      setNewSectionTitle("");
      setNewSectionDescription("");
      loadData();
    } catch (error) {
      console.error("Error adding section:", error);
      toast.error("Failed to add section");
    }
  };

  const handleUpdateSection = async (section: SyllabusSection) => {
    try {
      const { error } = await supabase
        .from("syllabus_sections")
        .update({
          title: section.title,
          description: section.description,
          is_active: section.is_active
        })
        .eq("id", section.id);

      if (error) throw error;
      
      toast.success("Section updated");
      setEditingSection(null);
      loadData();
    } catch (error) {
      console.error("Error updating section:", error);
      toast.error("Failed to update section");
    }
  };

  const handleDeleteSection = async (sectionId: string) => {
    try {
      const { error } = await supabase
        .from("syllabus_sections")
        .delete()
        .eq("id", sectionId);

      if (error) throw error;
      
      toast.success("Section deleted");
      loadData();
    } catch (error) {
      console.error("Error deleting section:", error);
      toast.error("Failed to delete section");
    }
  };

  const handleAddItem = async () => {
    if (!newItemTitle.trim()) {
      toast.error("Title is required");
      return;
    }
    if (!newItemDescription.trim()) {
      toast.error("Description is required");
      return;
    }
    if (newItemTitle.length > 80) {
      toast.error("Title must be 80 characters or less");
      return;
    }

    // Check item limit (100 per course)
    if (items.length >= 100) {
      toast.error("Maximum 100 syllabus items per course");
      return;
    }

    try {
      const sectionItems = items.filter(i => i.section_id === newItemSectionId);
      const maxOrder = sectionItems.length > 0 ? Math.max(...sectionItems.map(i => i.order_index)) : -1;
      
      const { error } = await supabase
        .from("syllabus_items")
        .insert({
          course_id: courseId,
          section_id: newItemSectionId,
          title: newItemTitle.trim(),
          description: newItemDescription.trim(),
          why_important: newItemWhyImportant.trim(),
          difficulty: (newItemDifficulty || null) as 'intro' | 'core' | 'stretch' | null,
          order_index: maxOrder + 1
        });

      if (error) throw error;
      
      toast.success("Syllabus item added");
      setNewItemTitle("");
      setNewItemDescription("");
      setNewItemWhyImportant("");
      setNewItemDifficulty("");
      setShowNewItemForm(false);
      loadData();
    } catch (error) {
      console.error("Error adding item:", error);
      toast.error("Failed to add item");
    }
  };

  const handleUpdateItem = async (item: SyllabusItem) => {
    if (!item.title.trim() || !item.description.trim()) {
      toast.error("Title and description are required");
      return;
    }

    try {
      const { error } = await supabase
        .from("syllabus_items")
        .update({
          title: item.title.trim(),
          description: item.description.trim(),
          why_important: item.why_important.trim(),
          difficulty: item.difficulty,
          is_active: item.is_active,
          section_id: item.section_id
        })
        .eq("id", item.id);

      if (error) throw error;
      
      toast.success("Item updated");
      setEditingItem(null);
      loadData();
    } catch (error) {
      console.error("Error updating item:", error);
      toast.error("Failed to update item");
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    try {
      const { error } = await supabase
        .from("syllabus_items")
        .delete()
        .eq("id", itemId);

      if (error) throw error;
      
      toast.success("Item deleted");
      loadData();
    } catch (error) {
      console.error("Error deleting item:", error);
      toast.error("Failed to delete item");
    }
  };

  const getDifficultyColor = (difficulty: string | null) => {
    switch (difficulty) {
      case 'intro': return 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400';
      case 'core': return 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400';
      case 'stretch': return 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-400';
      default: return 'bg-muted text-muted-foreground';
    }
  };

  const unsectionedItems = items.filter(i => !i.section_id);
  const itemsWithNoQuestions = items.filter(i => (i.question_count || 0) === 0);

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
    <div className="space-y-6">
      {/* Warnings */}
      {itemsWithNoQuestions.length > 0 && (
        <Card className="border-yellow-500/50 bg-yellow-50 dark:bg-yellow-950/20">
          <CardContent className="py-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-yellow-600 mt-0.5" />
              <div>
                <p className="font-medium text-yellow-800 dark:text-yellow-200">
                  {itemsWithNoQuestions.length} item{itemsWithNoQuestions.length !== 1 ? 's' : ''} with no linked questions
                </p>
                <p className="text-sm text-yellow-700 dark:text-yellow-300">
                  {itemsWithNoQuestions.slice(0, 3).map(i => i.title).join(", ")}
                  {itemsWithNoQuestions.length > 3 && ` and ${itemsWithNoQuestions.length - 3} more`}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Add Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Plus className="h-5 w-5" />
            Add Section (Optional)
          </CardTitle>
          <CardDescription>
            Sections help organize your syllabus items into groups
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="section-title">Section Title</Label>
              <Input
                id="section-title"
                value={newSectionTitle}
                onChange={(e) => setNewSectionTitle(e.target.value)}
                placeholder="e.g., Core Concepts"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="section-description">Description (Optional)</Label>
              <Input
                id="section-description"
                value={newSectionDescription}
                onChange={(e) => setNewSectionDescription(e.target.value)}
                placeholder="Brief description..."
              />
            </div>
          </div>
          <Button onClick={handleAddSection} disabled={!newSectionTitle.trim()}>
            <Plus className="h-4 w-4 mr-2" />
            Add Section
          </Button>
        </CardContent>
      </Card>

      {/* Sections and Items */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <BookOpen className="h-5 w-5" />
                Syllabus Items ({items.length}/100)
              </CardTitle>
              <CardDescription>
                Define learning objectives for your course
              </CardDescription>
            </div>
            <Button onClick={() => { setShowNewItemForm(true); setNewItemSectionId(null); }}>
              <Plus className="h-4 w-4 mr-2" />
              Add Item
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* New Item Form */}
          {showNewItemForm && (
            <Card className="border-primary/50 bg-primary/5">
              <CardHeader>
                <CardTitle className="text-lg">New Syllabus Item</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label>Title (max 80 chars) *</Label>
                  <Input
                    value={newItemTitle}
                    onChange={(e) => setNewItemTitle(e.target.value.slice(0, 80))}
                    placeholder="e.g., Understanding Supply and Demand"
                    maxLength={80}
                  />
                  <p className="text-xs text-muted-foreground">{newItemTitle.length}/80</p>
                </div>
                <div className="space-y-2">
                  <Label>Description *</Label>
                  <RichTextEditorCompact
                    content={newItemDescription}
                    onChange={setNewItemDescription}
                    placeholder="What this objective covers..."
                    rows={3}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Why It's Important (Optional)</Label>
                  <RichTextEditorCompact
                    content={newItemWhyImportant}
                    onChange={setNewItemWhyImportant}
                    placeholder="Why students need to understand this..."
                    rows={2}
                  />
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label>Section (Optional)</Label>
                    <Select value={newItemSectionId || "none"} onValueChange={(v) => setNewItemSectionId(v === "none" ? null : v)}>
                      <SelectTrigger>
                        <SelectValue placeholder="No section" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No section</SelectItem>
                        {sections.map(s => (
                          <SelectItem key={s.id} value={s.id}>{s.title}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Difficulty (Optional)</Label>
                    <Select value={newItemDifficulty} onValueChange={setNewItemDifficulty}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select difficulty" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="intro">Intro</SelectItem>
                        <SelectItem value="core">Core</SelectItem>
                        <SelectItem value="stretch">Stretch</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button onClick={handleAddItem}>
                    <Save className="h-4 w-4 mr-2" />
                    Save Item
                  </Button>
                  <Button variant="outline" onClick={() => setShowNewItemForm(false)}>
                    <X className="h-4 w-4 mr-2" />
                    Cancel
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Sections */}
          {sections.map((section) => {
            const sectionItems = items.filter(i => i.section_id === section.id);
            return (
              <Accordion key={section.id} type="single" collapsible className="border rounded-lg">
                <AccordionItem value={section.id} className="border-0">
                  <AccordionTrigger className="px-4 hover:no-underline">
                    <div className="flex items-center gap-3 flex-1">
                      <GripVertical className="h-4 w-4 text-muted-foreground cursor-grab" />
                      <div className="text-left flex-1">
                        <span className="font-medium">{section.title}</span>
                        {!section.is_active && (
                          <Badge variant="outline" className="ml-2">Inactive</Badge>
                        )}
                        <span className="text-sm text-muted-foreground ml-2">
                          ({sectionItems.length} items)
                        </span>
                      </div>
                    </div>
                  </AccordionTrigger>
                  <AccordionContent className="px-4 pb-4 space-y-4">
                    {section.description && (
                      <p className="text-sm text-muted-foreground">{section.description}</p>
                    )}
                    
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" onClick={() => setEditingSection(section.id)}>
                        <Edit2 className="h-3 w-3 mr-1" />
                        Edit Section
                      </Button>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <Button variant="outline" size="sm" className="text-destructive">
                            <Trash2 className="h-3 w-3 mr-1" />
                            Delete
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Delete Section?</AlertDialogTitle>
                            <AlertDialogDescription>
                              This will delete the section. Items will become unsectioned.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction onClick={() => handleDeleteSection(section.id)}>
                              Delete
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                      <Button 
                        size="sm" 
                        onClick={() => { setShowNewItemForm(true); setNewItemSectionId(section.id); }}
                      >
                        <Plus className="h-3 w-3 mr-1" />
                        Add Item
                      </Button>
                    </div>

                    {/* Items in this section */}
                    <div className="space-y-2 pl-4 border-l-2">
                      {sectionItems.length === 0 ? (
                        <p className="text-sm text-muted-foreground italic">No items in this section</p>
                      ) : (
                        sectionItems.map(item => (
                          <SyllabusItemCard
                            key={item.id}
                            item={item}
                            sections={sections}
                            courseId={courseId}
                            isEditing={editingItem === item.id}
                            onEdit={() => setEditingItem(item.id)}
                            onSave={(updated) => handleUpdateItem(updated)}
                            onDelete={() => handleDeleteItem(item.id)}
                            onCancel={() => setEditingItem(null)}
                            onQuestionsUpdated={loadData}
                            getDifficultyColor={getDifficultyColor}
                          />
                        ))
                      )}
                    </div>
                  </AccordionContent>
                </AccordionItem>
              </Accordion>
            );
          })}

          {/* Unsectioned Items */}
          {unsectionedItems.length > 0 && (
            <div className="space-y-2">
              <h4 className="font-medium text-muted-foreground">Unsectioned Items</h4>
              {unsectionedItems.map(item => (
                <SyllabusItemCard
                  key={item.id}
                  item={item}
                  sections={sections}
                  courseId={courseId}
                  isEditing={editingItem === item.id}
                  onEdit={() => setEditingItem(item.id)}
                  onSave={(updated) => handleUpdateItem(updated)}
                  onDelete={() => handleDeleteItem(item.id)}
                  onCancel={() => setEditingItem(null)}
                  onQuestionsUpdated={loadData}
                  getDifficultyColor={getDifficultyColor}
                />
              ))}
            </div>
          )}

          {items.length === 0 && !showNewItemForm && (
            <div className="text-center py-8 text-muted-foreground">
              <BookOpen className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>No syllabus items yet</p>
              <p className="text-sm">Add items to define your course learning objectives</p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

// Separate component for item cards
interface SyllabusItemCardProps {
  item: SyllabusItem;
  sections: SyllabusSection[];
  courseId: string;
  isEditing: boolean;
  onEdit: () => void;
  onSave: (item: SyllabusItem) => void;
  onDelete: () => void;
  onCancel: () => void;
  onQuestionsUpdated: () => void;
  getDifficultyColor: (difficulty: string | null) => string;
}

const SyllabusItemCard = ({ 
  item, 
  sections, 
  courseId,
  isEditing, 
  onEdit, 
  onSave, 
  onDelete, 
  onCancel,
  onQuestionsUpdated,
  getDifficultyColor 
}: SyllabusItemCardProps) => {
  const [editedItem, setEditedItem] = useState(item);
  const [questionSelectorOpen, setQuestionSelectorOpen] = useState(false);

  useEffect(() => {
    setEditedItem(item);
  }, [item]);

  if (isEditing) {
    return (
      <Card className="border-primary/50">
        <CardContent className="pt-4 space-y-4">
          <div className="space-y-2">
            <Label>Title *</Label>
            <Input
              value={editedItem.title}
              onChange={(e) => setEditedItem({...editedItem, title: e.target.value.slice(0, 80)})}
              maxLength={80}
            />
          </div>
          <div className="space-y-2">
            <Label>Description *</Label>
            <RichTextEditorCompact
              content={editedItem.description}
              onChange={(val) => setEditedItem({...editedItem, description: val})}
              placeholder="What this objective covers..."
              rows={2}
            />
          </div>
          <div className="space-y-2">
            <Label>Why It's Important (Optional)</Label>
            <RichTextEditorCompact
              content={editedItem.why_important}
              onChange={(val) => setEditedItem({...editedItem, why_important: val})}
              placeholder="Why students need to understand this..."
              rows={2}
            />
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-2">
              <Label>Section</Label>
              <Select 
                value={editedItem.section_id || "none"} 
                onValueChange={(v) => setEditedItem({...editedItem, section_id: v === "none" ? null : v})}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No section</SelectItem>
                  {sections.map(s => (
                    <SelectItem key={s.id} value={s.id}>{s.title}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Difficulty</Label>
              <Select 
                value={editedItem.difficulty || ""} 
                onValueChange={(v) => setEditedItem({...editedItem, difficulty: v as any || null})}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="intro">Intro</SelectItem>
                  <SelectItem value="core">Core</SelectItem>
                  <SelectItem value="stretch">Stretch</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-2 pt-6">
              <Switch
                checked={editedItem.is_active}
                onCheckedChange={(v) => setEditedItem({...editedItem, is_active: v})}
              />
              <Label>Active</Label>
            </div>
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => onSave(editedItem)}>
              <Save className="h-3 w-3 mr-1" />
              Save
            </Button>
            <Button size="sm" variant="outline" onClick={onCancel}>
              <X className="h-3 w-3 mr-1" />
              Cancel
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <Card className={!item.is_active ? "opacity-60" : ""}>
        <CardContent className="py-3">
          <div className="flex items-start justify-between gap-4">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="font-medium truncate">{item.title}</h4>
                {item.difficulty && (
                  <Badge className={getDifficultyColor(item.difficulty)}>
                    {item.difficulty}
                  </Badge>
                )}
                {!item.is_active && (
                  <Badge variant="outline">Inactive</Badge>
                )}
                <Button 
                  variant="ghost" 
                  size="sm" 
                  className="h-6 px-2 gap-1"
                  onClick={() => setQuestionSelectorOpen(true)}
                >
                  <Link2 className="h-3 w-3" />
                  {(item.question_count || 0) === 0 ? (
                    <span className="text-yellow-600">Link Questions</span>
                  ) : (
                    <span>{item.question_count} questions</span>
                  )}
                </Button>
              </div>
              <p className="text-sm text-muted-foreground mt-1 line-clamp-2">{item.description}</p>
            </div>
            <div className="flex gap-1">
              <Button variant="ghost" size="sm" onClick={onEdit}>
                <Edit2 className="h-3 w-3" />
              </Button>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="ghost" size="sm" className="text-destructive">
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete Item?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This will permanently delete "{item.title}" and all associated mastery data.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={onDelete}>Delete</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </div>
        </CardContent>
      </Card>

      <SyllabusQuestionSelector
        syllabusItemId={item.id}
        syllabusItemTitle={item.title}
        courseId={courseId}
        open={questionSelectorOpen}
        onOpenChange={setQuestionSelectorOpen}
        onSave={onQuestionsUpdated}
      />
    </>
  );
};
