<?php
namespace App\Controllers\Api;

class PengajuanIzinController extends BaseApiController
{
    private function user(): array { return session()->get('pengguna') ?? []; }

    private function visibleQuery()
    {
        $u=$this->user();
        $q=db_connect()->table('pengajuan_izin p')->join('siswa s','s.id=p.siswa_id')->join('kelas k','k.id=p.kelas_id');
        if(($u['peran']??'')==='orang_tua')return $q->where('p.siswa_id',(int)$u['anak_id']);
        if(($u['peran']??'')==='wali_kelas')return $q->where('k.wali_kelas_id',(int)$u['id']);
        return null;
    }

    public function index()
    {
        $q=$this->visibleQuery();
        if(!$q)return $this->respond(['message'=>'Pengajuan hanya dapat dilihat orangtua dan wali kelas.'],403);
        if(($this->user()['peran']??'')==='wali_kelas')$q->where('p.kelas_id',(int)$this->request->getGet('kelas_id'));
        $rows=$q->select('p.id,p.tanggal_mulai,p.tanggal_selesai,p.jumlah_hari,p.jenis_izin,p.keterangan,p.nama_lampiran,p.berkas_lampiran,p.mime_lampiran,p.dibuat_pada,s.nama_lengkap,s.nis')->orderBy('p.id','DESC')->get()->getResultArray();
        foreach($rows as &$row){
            $row['status']='Terkirim';
            $hasAttachment=$row['nama_lampiran']&&preg_match('/^[a-f0-9]{48}\.(pdf|jpg|png)$/D',(string)$row['berkas_lampiran'])&&is_file(WRITEPATH.'pengajuan-izin/'.$row['berkas_lampiran']);
            $row['lampiran_url']=$hasAttachment?site_url('api/pengajuan-izin/'.$row['id'].'/lampiran'):null;
            $row['preview_url']=$hasAttachment&&in_array($row['mime_lampiran'],['application/pdf','image/jpeg','image/png'],true)?$row['lampiran_url'].'?preview=1':null;
            unset($row['berkas_lampiran']);
        }
        $this->response->setHeader('Cache-Control','no-store');
        return $this->respond(['data'=>$rows]);
    }

    public function create()
    {
        $u=$this->user();
        if(($u['peran']??'')!=='orang_tua')return $this->respond(['message'=>'Pengajuan hanya dapat dikirim melalui akun orangtua.'],403);
        // All child/class identifiers come from the verified session, never the form.
        $student=db_connect()->table('siswa')->where(['id'=>(int)$u['anak_id'],'aktif'=>1])->get()->getRowArray();
        if(!$student)return $this->respond(['message'=>'Profil anak tidak ditemukan.'],404);
        $p=$this->request->getPost();
        $zone=new \DateTimeZone('Asia/Jakarta');
        $dates=[];
        foreach(['tanggal_mulai','tanggal_selesai'] as $key){
            $value=$p[$key]??null;
            $date=is_string($value)?\DateTimeImmutable::createFromFormat('!Y-m-d',$value,$zone):false;
            if(!$date||$date->format('Y-m-d')!==$value||(int)$date->format('Y')<2026||(int)$date->format('Y')>9998)return $this->respond(['message'=>'Isi tanggal mulai dan selesai dengan benar.'],422);
            $dates[]=$date;
        }
        [$start,$end]=$dates;
        $days=(int)$start->diff($end)->format('%r%a')+1;
        if($days<1||$days>60)return $this->respond(['message'=>'Rentang izin harus 1 sampai 60 hari; tanggal selesai tidak boleh sebelum tanggal mulai.'],422);
        if(!isset($p['jumlah_hari'])||!is_scalar($p['jumlah_hari'])||!preg_match('/^[1-9][0-9]?$/D',(string)$p['jumlah_hari'])||(int)$p['jumlah_hari']!==$days)return $this->respond(['message'=>'Jumlah hari harus sesuai rentang tanggal, termasuk tanggal mulai dan selesai.'],422);
        $type=$p['jenis_izin']??null;
        if(!is_string($type)||!in_array($type,['Keperluan keluarga','Keperluan administrasi','Kegiatan di luar sekolah','Lainnya'],true))return $this->respond(['message'=>'Pilih jenis keperluan izin.'],422);
        $note=$p['keterangan']??'';
        if(!is_string($note)||trim($note)===''||mb_strlen($note)>1000)return $this->respond(['message'=>'Alasan izin wajib diisi, maksimal 1.000 karakter.'],422);
        $row=['siswa_id'=>$student['id'],'kelas_id'=>$student['kelas_id'],'pengguna_id'=>$u['id'],'tanggal_mulai'=>$start->format('Y-m-d'),'tanggal_selesai'=>$end->format('Y-m-d'),'jumlah_hari'=>$days,'jenis_izin'=>$type,'keterangan'=>trim($note)];
        $file=$this->request->getFile('lampiran');$path=null;
        if($file&&$file->getError()!==UPLOAD_ERR_NO_FILE){
            if(!$file->isValid()||$file->getSize()>2*1024*1024)return $this->respond(['message'=>'Lampiran gagal diunggah atau melebihi 2 MB. Pilih kembali berkas.'],422);
            $types=['application/pdf'=>'pdf','image/jpeg'=>'jpg','image/png'=>'png'];
            $mime=$file->getMimeType();
            if(!isset($types[$mime]))return $this->respond(['message'=>'Gunakan surat izin berformat JPEG/JPG/PNG/PDF.'],422);
            $row['nama_lampiran']=mb_substr(preg_replace('/[\x00-\x1F\x7F]/u','',basename(str_replace('\\','/',$file->getClientName()))),0,255);
            $row['berkas_lampiran']=bin2hex(random_bytes(24)).'.'.$types[$mime];
            $row['mime_lampiran']=$mime;
            $path=WRITEPATH.'pengajuan-izin/'.$row['berkas_lampiran'];
        }
        $db=db_connect();
        try{
            // Serialize submissions per child to reject overlaps and double clicks.
            $db->transBegin();
            $db->query('SELECT id FROM siswa WHERE id=? FOR UPDATE',[$student['id']]);
            $overlap=$db->table('pengajuan_izin')->where('siswa_id',$student['id'])->where('tanggal_mulai <=',$row['tanggal_selesai'])->where('tanggal_selesai >=',$row['tanggal_mulai'])->countAllResults();
            if($overlap){$db->transRollback();return $this->respond(['message'=>'Sudah ada pengajuan untuk tanggal tersebut. Periksa riwayat pengajuan atau hubungi wali kelas.'],409);}
            $other=$db->table('pengajuan_sakit')->where('siswa_id',$student['id'])->where('tanggal_mulai <=',$row['tanggal_selesai'])->where('tanggal_selesai >=',$row['tanggal_mulai'])->countAllResults();
            if($other){$db->transRollback();return $this->respond(['message'=>'Sudah ada pengajuan sakit/izin pada rentang tanggal tersebut. Hubungi wali kelas untuk perubahan status.'],409);}
            if($path)$file->move(WRITEPATH.'pengajuan-izin',$row['berkas_lampiran']);
            $db->table('pengajuan_izin')->insert($row);
            $id=$db->insertID();
            $attendance=\App\Libraries\ParentRequestAttendance::apply($row,'Izin',(int)$id);
            $studentName=(string)$student['nama_lengkap'];
            $dateLabel=$start->format('d-m-Y').($start->format('Y-m-d')!==$end->format('Y-m-d')?' s.d. '.$end->format('d-m-Y'):'');
            $message="Pengajuan izin untuk {$studentName} ({$dateLabel}) · {$row['jenis_izin']}.";
            if(trim($row['keterangan']??''))$message.="\nKeterangan orangtua: ".trim($row['keterangan']);
            if(!empty($row['nama_lampiran']))$message.="\nSurat izin terlampir.";
            $classOwner=$db->table('kelas')->select('wali_kelas_id')->where('id',(int)$student['kelas_id'])->get()->getRowArray();
            $notificationOwner=(int)($classOwner['wali_kelas_id']??$u['id']);
            $db->table('notifikasi')->insert(['pengguna_id'=>$notificationOwner,'kelas_id'=>(int)$student['kelas_id'],'judul'=>'Pengajuan Izin · '.$studentName,'isi'=>$message,'jenis'=>'Pengajuan Izin #'.$id,'sudah_dibaca'=>0]);
            if($db->transStatus()===false)throw new \RuntimeException('Pengajuan gagal disimpan.');
            $db->transCommit();
        }catch(\Throwable $error){
            $db->transRollback();if($path&&is_file($path))unlink($path);
            log_message('error','Pengajuan izin gagal: {error}',['error'=>$error->getMessage()]);
            return $this->respond(['message'=>'Pengajuan belum tersimpan. Silakan coba kembali.'],500);
        }
        return $this->respond(['ok'=>true,'id'=>$id,'absensi'=>$attendance,'message'=>'Pengajuan berhasil dikirim. Status Izin otomatis diisi pada hari sekolah; Libur dan PJJ tetap berlaku.'],201);
    }

    public function delete(int $id)
    {
        if(($this->user()['peran']??'')!=='wali_kelas')return $this->respond(['message'=>'Pengajuan hanya dapat dihapus oleh wali kelas.'],403);
        $query=$this->visibleQuery();
        if(!$query)return $this->respond(['message'=>'Pengajuan hanya dapat dihapus oleh wali kelas.'],403);
        $row=$query->select('p.*,s.nama_lengkap')->where('p.id',$id)->get()->getRowArray();
        if(!$row)return $this->respond(['message'=>'Pengajuan tidak ditemukan.'],404);

        $db=db_connect();
        try{
            $db->transBegin();
            $db->table('absensi')->where(['siswa_id'=>(int)$row['siswa_id'],'kelas_id'=>(int)$row['kelas_id'],'status'=>'Izin','dicatat_oleh'=>(int)$row['pengguna_id']])
                ->where('tanggal >=',$row['tanggal_mulai'])->where('tanggal <=',$row['tanggal_selesai'])
                ->like('keterangan','Pengajuan izin orangtua #'.$id.':','after')->delete();
            $db->table('notifikasi')->where(['kelas_id'=>(int)$row['kelas_id'],'judul'=>'Pengajuan Izin · '.$row['nama_lengkap'],'jenis'=>'Pengajuan Izin #'.$id])->delete();
            $db->table('pengajuan_izin')->where('id',$id)->delete();
            if($db->transStatus()===false)throw new \RuntimeException('Pengajuan gagal dihapus.');
            $db->transCommit();
        }catch(\Throwable $error){
            $db->transRollback();
            log_message('error','Penghapusan pengajuan izin gagal: {error}',['error'=>$error->getMessage()]);
            return $this->respond(['message'=>'Pengajuan belum berhasil dihapus. Silakan coba kembali.'],500);
        }
        if(preg_match('/^[a-f0-9]{48}\.(pdf|jpg|png)$/D',(string)$row['berkas_lampiran'])){
            $path=WRITEPATH.'pengajuan-izin/'.$row['berkas_lampiran'];if(is_file($path))unlink($path);
        }
        return $this->respond(['ok'=>true,'message'=>'Pengajuan izin berhasil dihapus.']);
    }

    public function attachment(int $id)
    {
        $q=$this->visibleQuery();
        if(!$q)return $this->respond(['message'=>'Anda tidak memiliki akses ke lampiran ini.'],403);
        $row=$q->select('p.berkas_lampiran,p.nama_lampiran,p.mime_lampiran')->where('p.id',$id)->get()->getRowArray();
        if(!$row||!$row['berkas_lampiran']||!is_file(WRITEPATH.'pengajuan-izin/'.$row['berkas_lampiran']))return $this->respond(['message'=>'Lampiran tidak ditemukan.'],404);
        $response=$this->response->download(WRITEPATH.'pengajuan-izin/'.$row['berkas_lampiran'],null)->setFileName($row['nama_lampiran'])->setHeader('Cache-Control','private, no-store')->setHeader('X-Content-Type-Options','nosniff');
        if($this->request->getGet('preview')==='1'){
            if(!in_array($row['mime_lampiran'],['application/pdf','image/jpeg','image/png'],true))return $this->respond(['message'=>'Format lampiran tidak mendukung preview.'],415);
            return $response->setContentType($row['mime_lampiran'])->inline()->setHeader('X-Frame-Options','SAMEORIGIN')->setHeader('Content-Security-Policy',"frame-ancestors 'self'");
        }
        return $response;
    }
}
