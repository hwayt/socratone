import { supabase } from "@/integrations/supabase/client";

/**
 * Photos of student work live in the private "student-work" bucket at <user id>/<question id>/<file>.
 * attempts.images and photo_uploads.image_url store them as "student-work/<path>"; older rows may still
 * hold public question-images URLs. Display them through useSignedUrls / getSignedUrl.
 */
export const STUDENT_WORK_BUCKET = "student-work";
const PREFIX = `${STUDENT_WORK_BUCKET}/`;

export const isStudentWorkRef = (ref: string) => ref.startsWith(PREFIX);
export const studentWorkPath = (ref: string) => ref.slice(PREFIX.length);

const safeName = (name: string) => name.replace(/[^A-Za-z0-9._-]/g, "_").slice(-80) || "photo.jpg";

/** Uploads a photo of the signed-in student's work and returns its stored reference. */
export async function uploadStudentWork(file: File, questionId: string | undefined): Promise<string> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in");
  const path = `${user.id}/${questionId || "other"}/${Date.now()}-${safeName(file.name)}`;
  const { error } = await supabase.storage.from(STUDENT_WORK_BUCKET).upload(path, file, { contentType: file.type || undefined });
  if (error) throw error;
  return PREFIX + path;
}
