DECLARE
  v_item JSONB;
  v_count INT := 0;
  v_max_rep BIGINT := 0;
  v_max_waktu TIMESTAMP := NULL;
  v_cur_waktu TIMESTAMP;
  v_id UUID;
  v_nomor_akta INT;
  v_nomor_rep BIGINT;
  v_tanggal DATE;
  v_jam TIME;
  v_nama_akta TEXT;
  v_para_pihak TEXT;
  v_sifat_akta TEXT;
  v_status VARCHAR(10);
  v_periode DATE;
  v_caller_uid UUID;
  v_caller_role VARCHAR(20);
  v_existing_rep BIGINT;
BEGIN
  -- Validasi otorisasi ketat: Wajib ada sesi login
  v_caller_uid := auth.uid();
  IF v_caller_uid IS NULL THEN
    RAISE EXCEPTION 'E-AUTH-01: Operasi migrasi batch membutuhkan sesi login resmi.';
  END IF;

  SELECT role INTO v_caller_role FROM public.user_profiles WHERE id = v_caller_uid;
  IF v_caller_role IS NULL THEN
    v_caller_role := auth.jwt() -> 'user_metadata' ->> 'role';
  END IF;

  IF v_caller_role IS NULL OR v_caller_role NOT IN ('ADMIN', 'NOTARIS') THEN
    RAISE EXCEPTION 'E-AUTH-02: Hanya Administrator atau Notaris yang memiliki hak migrasi batch akta fisik.';
  END IF;

  -- Kunci counter repertorium
  PERFORM 1 FROM public.counter_repertorium WHERE id = 1 FOR UPDATE;

  -- Validasi Bentrokan (Conflict Check): Gagalkan transaksi jika ada Nomor Repertorium yang sudah terdaftar
  SELECT a.nomor_repertorium INTO v_existing_rep
  FROM jsonb_array_elements(p_deeds) elem
  JOIN public.akta a ON (elem->>'nomor_repertorium')::BIGINT = a.nomor_repertorium
  LIMIT 1;

  IF v_existing_rep IS NOT NULL THEN
    RAISE EXCEPTION 'E-DUP-REP: Nomor repertorium R-% sudah terdaftar di basis data. Seluruh batch dibatalkan.', v_existing_rep;
  END IF;

  FOR v_item IN 
    SELECT value FROM jsonb_array_elements(p_deeds)
        ORDER BY (
      (value->>'tanggal_akta')::date + 
      COALESCE(
        CASE 
          WHEN NULLIF(REGEXP_REPLACE(TRIM(COALESCE(value->>'jam_akta', '')), '[^\d.:]', '', 'g'), '') IS NULL THEN '12:00:00'::time
          WHEN REGEXP_REPLACE(TRIM(COALESCE(value->>'jam_akta', '')), '[^\d.:]', '', 'g') ~ '^\d{4}$' THEN
            (SUBSTRING(REGEXP_REPLACE(TRIM(COALESCE(value->>'jam_akta', '')), '[^\d.:]', '', 'g') FROM 1 FOR 2) || ':' || 
             SUBSTRING(REGEXP_REPLACE(TRIM(COALESCE(value->>'jam_akta', '')), '[^\d.:]', '', 'g') FROM 3 FOR 2))::time
          ELSE REPLACE(REGEXP_REPLACE(TRIM(COALESCE(value->>'jam_akta', '')), '[^\d.:]', '', 'g'), '.', ':')::time
        END,
        '12:00:00'::time
      )) ASC
  LOOP
    v_nomor_rep := (v_item->>'nomor_repertorium')::BIGINT;
    v_nomor_akta := (v_item->>'nomor_akta')::INT;
    v_tanggal := (v_item->>'tanggal_akta')::DATE;
        -- Penanganan fleksibel waktu titik (13.00) maupun titik dua (22:00)
    v_jam := COALESCE(
      CASE 
        WHEN NULLIF(REGEXP_REPLACE(TRIM(COALESCE(v_item->>'jam_akta', '')), '[^\d.:]', '', 'g'), '') IS NULL THEN '12:00:00'::time
        WHEN REGEXP_REPLACE(TRIM(COALESCE(v_item->>'jam_akta', '')), '[^\d.:]', '', 'g') ~ '^\d{4}$' THEN
          (SUBSTRING(REGEXP_REPLACE(TRIM(COALESCE(v_item->>'jam_akta', '')), '[^\d.:]', '', 'g') FROM 1 FOR 2) || ':' || 
           SUBSTRING(REGEXP_REPLACE(TRIM(COALESCE(v_item->>'jam_akta', '')), '[^\d.:]', '', 'g') FROM 3 FOR 2))::time
        ELSE REPLACE(REGEXP_REPLACE(TRIM(COALESCE(v_item->>'jam_akta', '')), '[^\d.:]', '', 'g'), '.', ':')::time
      END,
      '12:00:00'::time
    );
    v_cur_waktu := v_tanggal + v_jam;
    v_periode := date_trunc('month', v_tanggal)::DATE;
    v_nama_akta := COALESCE(v_item->>'nama_akta', 'Akta Migrasi Fisik');
    v_para_pihak := COALESCE(v_item->>'para_pihak', '-');
    v_sifat_akta := COALESCE(v_item->>'sifat_akta', v_nama_akta);
    v_status := COALESCE(v_item->>'status', 'AKTIF');

    IF v_nomor_rep IS NULL OR v_nomor_rep <= 0 THEN
      RAISE EXCEPTION 'E-BATCH-01: Baris batch memuat nomor repertorium tidak valid: %', v_nomor_rep;
    END IF;

    INSERT INTO public.akta (
      nomor_akta, periode, nomor_repertorium, tanggal_akta, jam_akta, waktu_akta,
      nama_akta, jenis_akta, para_pihak, sifat_akta, bentuk_dokumen, status,
      test_run_id, created_by, created_by_name, created_at, committed_at, updated_at
    ) VALUES (
      v_nomor_akta, v_periode, v_nomor_rep, v_tanggal, v_jam, v_cur_waktu,
      v_nama_akta, 'Migrasi Akta Fisik', v_para_pihak, v_sifat_akta, 'Minuta', v_status,
      p_test_run_id, v_caller_uid, p_actor_name, now(), now(), now()
    ) RETURNING id INTO v_id;

    IF v_id IS NOT NULL THEN
      INSERT INTO public.repertorium (
        nomor_repertorium, akta_id, nomor_akta, tanggal_akta, nama_akta, para_pihak, status, created_at
      ) VALUES (
        v_nomor_rep, v_id, v_nomor_akta, v_tanggal, v_nama_akta, v_para_pihak, v_status, now()
      ) ;

      v_count := v_count + 1;
      IF v_nomor_rep > v_max_rep THEN
        v_max_rep := v_nomor_rep;
      END IF;
      IF v_max_waktu IS NULL OR v_cur_waktu > v_max_waktu THEN
        v_max_waktu := v_cur_waktu;
      END IF;
    END IF;
  END LOOP;

  IF v_max_rep > 0 THEN
    UPDATE public.counter_repertorium
    SET last_number = GREATEST(last_number, v_max_rep),
        last_waktu_akta = COALESCE(v_max_waktu, last_waktu_akta),
        updated_at = now()
    WHERE id = 1;
  END IF;

  INSERT INTO public.counter_akta_bulanan (periode, last_number, updated_at)
  SELECT 
    date_trunc('month', (item->>'tanggal_akta')::date)::date AS periode,
    MAX((item->>'nomor_akta')::int) AS last_number,
    now()
  FROM jsonb_array_elements(p_deeds) AS item
  WHERE (item->>'nomor_akta') IS NOT NULL AND (item->>'nomor_akta')::int > 0
  GROUP BY 1
  ON CONFLICT (periode) DO UPDATE
  SET last_number = GREATEST(counter_akta_bulanan.last_number, EXCLUDED.last_number),
      updated_at = now();

  -- Audit log immutable (mencatat actor_id dan test_run_id)
  INSERT INTO public.audit_logs (
    actor_id, actor_name, actor_role, action, table_name, record_id, record_identifier,
    after_state, test_run_id, ip_address, created_at
  ) VALUES (
    v_caller_uid, p_actor_name, p_actor_role, 'BATCH_COMMIT', 'akta', gen_random_uuid(),
    'Migrasi Fisik Sukses: ' || v_count || ' Akta',
    jsonb_build_object('total_migrated', v_count, 'last_repertorium', v_max_rep),
    p_test_run_id,
    public.get_client_ip(), now()
  );

  RETURN jsonb_build_object(
    'success', true,
    'migrated_count', v_count,
    'total_committed', v_count,
    'max_repertorium', v_max_rep
  );
END;