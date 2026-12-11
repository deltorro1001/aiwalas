<?php
namespace App\Controllers\Api;

class RekapAbsenKelasController extends BaseApiController
{
    public function index()
    {
        $now=new \DateTimeImmutable('now',new \DateTimeZone('Asia/Jakarta'));
        $year=$this->request->getGet('tahun')??$now->format('Y');
        $class=$this->request->getGet('kelas_id');
        $semester=$this->request->getGet('semester')??'Ganjil';
        $from=$this->request->getGet('dari_tanggal');
        $to=$this->request->getGet('hingga_tanggal');
        if(!is_string($year)||!preg_match('/^[0-9]{4}$/D',$year)||(int)$year<1000||(int)$year>9998)return $this->respond(['message'=>'Pilih tahun yang valid (1000–9998).'],422);
        if(!is_string($class)||!preg_match('/^[1-9][0-9]*$/D',$class))return $this->respond(['message'=>'Kelas wajib dipilih.'],422);
        if(!in_array($semester,['Ganjil','Genap'],true))return $this->respond(['message'=>'Semester tidak valid.'],422);
        if(($from===null)!==($to===null))return $this->respond(['message'=>'Tanggal mulai dan tanggal akhir harus diisi bersama.'],422);
        if($from!==null){
            foreach([$from,$to] as $date){if(!is_string($date)||!preg_match('/^([0-9]{4})-([0-9]{2})-([0-9]{2})$/D',$date,$parts)||!checkdate((int)$parts[2],(int)$parts[3],(int)$parts[1]))return $this->respond(['message'=>'Rentang tanggal tidak valid.'],422);}
            if($from>$to)return $this->respond(['message'=>'Tanggal akhir tidak boleh sebelum tanggal mulai.'],422);
        }
        $db=db_connect();
        $user=$this->currentUser();
        $query=$db->table('kelas')->select('id,nama_kelas')->where('id',(int)$class);
        if(($user['peran']??'')==='sekretaris'){
            $own=$db->table('siswa')->where(['nis'=>$user['nis']??'','kelas_id'=>(int)$class,'aktif'=>1])->countAllResults();
            if(!$own)return $this->respond(['message'=>'Kelas tidak dapat diakses.'],404);
        }elseif(($user['peran']??'')==='guru'){
            if(!\App\Libraries\TeacherAssignments::has((int)$class,(int)($user['guru_id']??0)))return $this->respond(['message'=>'Kelas tidak dapat diakses.'],404);
        }else $query->where('wali_kelas_id',(int)$user['id']);
        $klass=$query->get()->getRowArray();
        if(!$klass)return $this->respond(['message'=>'Kelas tidak dapat diakses.'],404);
        $this->response->setHeader('Cache-Control','private, no-store');
        return $this->respond(\App\Libraries\ClassAttendanceRecap::build($klass,(int)$year,$semester,$db,$from,$to));
    }
}
