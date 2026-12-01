-- Merge and remove the 4 duplicate class rows created during initial setup, preserving every student enrollment, lesson, delivery, and combo link.
BEGIN;

DO $$
DECLARE
  pair record;
BEGIN
  FOR pair IN
    SELECT * FROM (VALUES
      ('dd4c0822-3d2b-4658-8e23-21cfcdb66654'::uuid, '63c4d864-e393-41e5-b1a8-21276d25a366'::uuid), -- 2027 Revision
      ('35c9b957-9434-4b5e-88ac-fc50a703e325'::uuid, '82566b86-a2b3-4202-aa17-49a057a4e3ce'::uuid), -- 2028 Paper Class
      ('4fa5df7d-e9f2-4f43-b1c3-dd188d5cc58e'::uuid, '3dc18520-ebb2-49f2-8efd-e74ff688e82b'::uuid), -- 2028 Theory
      ('04bcf325-622a-46fd-b80f-0c89d4b8dd0a'::uuid, 'cee372b5-e898-4703-8265-2fdd2bdfd1e8'::uuid)  -- 2028 Theory + Paper Class
    ) AS t(old_id, keep_id)
  LOOP
    -- Only merge if both rows still exist
    IF EXISTS (SELECT 1 FROM public.classes WHERE id = pair.old_id)
       AND EXISTS (SELECT 1 FROM public.classes WHERE id = pair.keep_id) THEN

      -- Move lessons, attendance, papers, notices, exams, events, timetable_entries
      UPDATE public.lessons SET class_id = pair.keep_id WHERE class_id = pair.old_id;
      UPDATE public.attendance SET class_id = pair.keep_id WHERE class_id = pair.old_id;
      UPDATE public.papers SET class_id = pair.keep_id WHERE class_id = pair.old_id;
      UPDATE public.notices SET class_id = pair.keep_id WHERE class_id = pair.old_id;
      UPDATE public.exams SET class_id = pair.keep_id WHERE class_id = pair.old_id;
      UPDATE public.events SET class_id = pair.keep_id WHERE class_id = pair.old_id;
      UPDATE public.timetable_entries SET class_id = pair.keep_id WHERE class_id = pair.old_id;

      -- Move class_live_defaults if keep_id doesn't already have one
      INSERT INTO public.class_live_defaults (class_id, live_url, updated_at)
      SELECT pair.keep_id, live_url, updated_at
      FROM public.class_live_defaults WHERE class_id = pair.old_id
      ON CONFLICT (class_id) DO NOTHING;
      DELETE FROM public.class_live_defaults WHERE class_id = pair.old_id;

      -- Move tute_skips without conflicting
      INSERT INTO public.tute_skips (class_id, month, note, created_by, created_at)
      SELECT pair.keep_id, month, note, created_by, created_at
      FROM public.tute_skips WHERE class_id = pair.old_id
      ON CONFLICT (class_id, month) DO NOTHING;
      DELETE FROM public.tute_skips WHERE class_id = pair.old_id;

      -- Move combo_items
      INSERT INTO public.combo_items (combo_id, class_id)
      SELECT combo_id, pair.keep_id FROM public.combo_items WHERE class_id = pair.old_id
      ON CONFLICT DO NOTHING;
      DELETE FROM public.combo_items WHERE class_id = pair.old_id OR combo_id = pair.old_id;

      -- Move non-conflicting deliveries & enrollments
      UPDATE public.deliveries d
         SET class_id = pair.keep_id
       WHERE d.class_id = pair.old_id
         AND NOT EXISTS (
           SELECT 1 FROM public.deliveries d2
           WHERE d2.student_id = d.student_id AND d2.class_id = pair.keep_id AND d2.month = d.month AND d2.kind = 'class_tute'
         );

      UPDATE public.enrollments e
         SET class_id = pair.keep_id
       WHERE e.class_id = pair.old_id
         AND NOT EXISTS (
           SELECT 1 FROM public.enrollments e2
           WHERE e2.student_id = e.student_id AND e2.class_id = pair.keep_id AND e2.month = e.month
         )
         AND NOT (
           e.status = 'pending' AND EXISTS (
             SELECT 1 FROM public.enrollments e3
             WHERE e3.student_id = e.student_id AND e3.class_id = pair.keep_id AND e3.status = 'pending'
           )
         );

      -- Copy banner / description from old row only if keep row lacks them
      UPDATE public.classes k
         SET banner_url = COALESCE(k.banner_url, o.banner_url),
             banner_config = COALESCE(k.banner_config, o.banner_config),
             description = COALESCE(k.description, o.description)
        FROM public.classes o
       WHERE k.id = pair.keep_id AND o.id = pair.old_id;

      -- Remove the duplicate class row
      DELETE FROM public.classes WHERE id = pair.old_id;
    END IF;
  END LOOP;
END $$;

-- Prevent duplicate active classes with the exact same title & town in the future
CREATE UNIQUE INDEX IF NOT EXISTS classes_active_title_town_uniq
  ON public.classes (lower(trim(title)), COALESCE(town, ''))
  WHERE is_active = true;

COMMIT;
