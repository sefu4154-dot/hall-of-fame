revoke all on function public.cast_vote(uuid,text,text) from public,anon;
grant execute on function public.cast_vote(uuid,text,text) to authenticated;
revoke all on function public.reset_all_votes() from public,anon;
grant execute on function public.reset_all_votes() to authenticated;
revoke all on function public.handle_new_user() from public,anon,authenticated;
