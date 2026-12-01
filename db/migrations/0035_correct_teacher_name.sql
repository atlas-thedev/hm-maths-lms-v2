update public.classes
   set description = replace(replace(description, 'හසිත මඳුසංක', 'හසිත මධුසංක'), 'හසිත මදුසංක', 'හසිත මධුසංක')
 where description like '%හසිත මඳුසංක%' or description like '%හසිත මදුසංක%';
