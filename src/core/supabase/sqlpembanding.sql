DECLARE
  v_waktu TIMESTAMP := p_tanggal + p_jam;
  v_periode DATE := date_trunc('month', p_tanggal)::date;
  v_last_waktu TIMESTAMP;
  v_no_rep BIGINT;
  v_no_akta INT;
  v_id UUID;
  v_diff_minutes NUMERIC;
  v_min_interval INT := 5;
  v_existing_max_akta INT;
  v_existing_max_rep BIGINT;
BEGIN

  -- 0. Tentukan interval minimal berdasarkan jenis akta
  -- Khusus Jaminan Fidusia, diberikan toleransi jeda 2 menit
  -- Tentukan interval minimal berdasarkan jenis akta
  IF LOWER(COALESCE(p_nama_akta, '')) LIKE '%fidusia%'
    OR LOWER(COALESCE(p_jenis_akta, '')) LIKE '%fidusia%' THEN
    v_min_interval := 2;
  ELSE
    v_min_interval := 5;
  END IF;

  -- 1. KUNCI STATE PENOMORAN DENGAN ROW-LEVEL LOCK (SELECT ... FOR UPDATE)
  SELECT last_waktu_akta, last_number INTO v_last_waktu, v_no_rep 
  FROM public.counter_repertorium
  WHERE id = 1 FOR UPDATE;  

  -- 2. VALIDASI KRONOLOGIS TERHADAP AKTA TERAKHIR (BR-05 & BR-06)
  IF v_last_waktu IS NOT NULL THEN
    IF v_waktu <= v_last_waktu THEN
      RAISE EXCEPTION 'E-KRONO-01: Waktu akta (% %) lebih awal atau sama dengan akta terakhir (%). Pencatatan terlambat ditolak (BR-06).',
        p_tanggal, p_jam, v_last_waktu;
    END IF;

    IF v_waktu::date = v_last_waktu::date THEN
      v_diff_minutes := EXTRACT(EPOCH FROM (v_waktu - v_last_waktu)) / 60;
      IF v_diff_minutes < v_min_interval THEN
        RAISE EXCEPTION 'E-KRONO-02: Interval antara dua akta pada tanggal yang sama minimal % menit (Akta: %). Selisih saat ini: % menit dari akta terakhir (%).',
          v_min_interval, p_nama_akta, ROUND(v_diff_minutes), v_last_waktu;
      END IF;
    END IF;
  END IF;

  -- 3. COUNTER NOMOR AKTA BULANAN (Reset Menjadi 1 pada Bulan Baru - BR-01)
  INSERT INTO public.counter_akta_bulanan (periode, last_number) 
  VALUES (v_periode, 0)
  ON CONFLICT (periode) DO NOTHING;

  SELECT COALESCE(MAX(nomor_akta), 0) INTO v_existing_max_akta
  FROM public.akta
  WHERE periode = v_periode;

  UPDATE public.counter_akta_bulanan 
  SET last_number = GREATEST(last_number, v_existing_max_akta) + 1, updated_at = now()
  WHERE periode = v_periode 
  RETURNING last_number INTO v_no_akta;

  -- 4. COUNTER NOMOR REPERTORIUM (Kumulatif Tunggal - BR-02)
  SELECT COALESCE(MAX(nomor_repertorium), 0) INTO v_existing_max_rep
  FROM public.akta;

  UPDATE public.counter_repertorium 
  SET last_number = GREATEST(last_number, v_existing_max_rep) + 1,
      last_waktu_akta = v_waktu,
      updated_at = now()
  WHERE id = 1 
  RETURNING last_number INTO v_no_rep;

  -- 5. SIMPAN RECORD AKTA
  INSERT INTO public.akta (
    nomor_akta, periode, nomor_repertorium, tanggal_akta, jam_akta, waktu_akta,
    nama_akta, jenis_akta, para_pihak, sifat_akta, bentuk_dokumen, status,
    batch_id, test_run_id, created_by_name, created_at, committed_at, updated_at
  ) VALUES (
    v_no_akta, v_periode, v_no_rep, p_tanggal, p_jam, v_waktu,
    p_nama_akta, p_jenis_akta, p_para_pihak, p_sifat_akta, p_bentuk_dokumen, 'AKTIF',
    p_batch_id, p_test_run_id, p_actor_name, now(), now(), now()
  ) RETURNING id INTO v_id;

  -- 6. BENTUK OTOMATIS RECORD REPERTORIUM DALAM SATU TRANSAKSI (FR-05)
  INSERT INTO public.repertorium (
    nomor_repertorium, akta_id, nomor_akta, tanggal_akta, nama_akta, para_pihak, status, created_at
  ) VALUES (
    v_no_rep, v_id, v_no_akta, p_tanggal, p_nama_akta, p_para_pihak, 'AKTIF', now()
  );

  -- 7. CATAT EVENT IMMUTABLE AUDIT TRAIL
  INSERT INTO public.audit_logs (
    actor_id, actor_name, actor_role, action, table_name, record_id, record_identifier,
    before_state, after_state, test_run_id, ip_address, created_at
  ) VALUES (
    auth.uid(), p_actor_name, p_actor_role, 'INSERT', 'akta', v_id,
    'Akta No. ' || v_no_akta || ' / R-' || v_no_rep,
    NULL,
    jsonb_build_object(
      'nomor_akta', v_no_akta,
      'nomor_repertorium', v_no_rep,
      'tanggal_akta', p_tanggal,
      'jam_akta', p_jam,
      'nama_akta', p_nama_akta,
      'para_pihak', p_para_pihak,
      'actor_name', p_actor_name,
      'batch_id', p_batch_id,
      'test_run_id', p_test_run_id,
      'interval_applied', v_min_interval
    ),
    p_test_run_id,
    public.get_client_ip(), now()
  );

  RETURN QUERY SELECT v_id, v_no_akta, v_no_rep, v_waktu;
END;