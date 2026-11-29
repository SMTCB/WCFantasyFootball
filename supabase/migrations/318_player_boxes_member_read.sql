-- ============================================================
-- 318: player_boxes rows are readable by members and the creator only
--
-- player_boxes_select (migration 197) was USING (true) for authenticated,
-- which is wider than any screen needs: the app reads tennis leagues only
-- through SECURITY DEFINER functions, and the Edge Functions that read the
-- table use the service role. The row carries invite_code, so reads are
-- limited to the people who are meant to hold that code.
--
-- The creator clause keeps player_boxes_update (creator only) working: an
-- UPDATE also has to pass the SELECT policy for the rows it touches.
--
-- Needs is_player_box_member() from migration 260.
-- ============================================================

ALTER POLICY "player_boxes_select" ON public.player_boxes
  USING (public.is_player_box_member(id) OR created_by = auth.uid());
