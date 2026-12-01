update public.timetable_entries
   set fee_label = ''
 where btrim(fee_label) in ('පළමු දින නොමිලේ', 'පලමු දින නොමිලේ');
