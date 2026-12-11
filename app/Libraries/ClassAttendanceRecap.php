<?php
namespace App\Libraries;

final class ClassAttendanceRecap
{
    public static function build(array $klass,int $year,string $semester,$db=null,?string $from=null,?string $to=null): array
    {
        $db=$db??db_connect();
        $empty=static fn()=>['sakit'=>0,'izin'=>0,'alpha'=>0,'terlambat'=>0];
        $monthNames=['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
        $rangeFrom=$from??($year.'-01-01');$rangeTo=$to??($year.'-12-31');$months=[];
        $cursor=(new \DateTimeImmutable(substr($rangeFrom,0,7).'-01'))->setTime(0,0);
        $last=(new \DateTimeImmutable(substr($rangeTo,0,7).'-01'))->setTime(0,0);
        while($cursor<=$last){$m=(int)$cursor->format('n');$y=(int)$cursor->format('Y');$key=$cursor->format('Y-m');$months[$key]=['bulan'=>$m,'tahun'=>$y,'label'=>$monthNames[$m-1].' '.$y]+$empty();$cursor=$cursor->modify('+1 month');}
        $students=[];
        foreach($db->table('siswa')->select('id,nis,nama_lengkap')->where('kelas_id',(int)$klass['id'])->orderBy('nama_lengkap')->get()->getResultArray() as $row){
            $row['bulanan']=$months;$row['total']=$empty();$students[$row['id']]=$row;
        }
        if($students){
            $query=$db->table('absensi')->select('siswa_id,YEAR(tanggal) AS tahun,MONTH(tanggal) AS bulan,status,COUNT(*) AS jumlah',false)
                ->where(['kelas_id'=>(int)$klass['id'],'semester'=>$semester])->where('tanggal >=',$rangeFrom)->where('tanggal <=',$rangeTo)
                ->where(\App\Libraries\SchoolCalendar::attendanceFilterSql('tanggal'),null,false)
                ->whereIn('siswa_id',array_keys($students))->whereIn('status',['Sakit','Izin','Alpha','Terlambat'])->groupBy('siswa_id,YEAR(tanggal),MONTH(tanggal),status');
            $rows=$query->get()->getResultArray();
            foreach($rows as $row){
                $key=['Sakit'=>'sakit','Izin'=>'izin','Alpha'=>'alpha','Terlambat'=>'terlambat'][$row['status']];
                $n=(int)$row['jumlah'];$m=(int)$row['bulan'];$period=sprintf('%04d-%02d',(int)$row['tahun'],$m);
                if(!isset($months[$period]))continue;
                $students[$row['siswa_id']]['bulanan'][$period][$key]=$n;
                $students[$row['siswa_id']]['total'][$key]+=$n;$months[$period][$key]+=$n;
            }
        }
        $total=$empty();foreach($months as $row)foreach(array_keys($total) as $key)$total[$key]+=$row[$key];
        foreach($students as &$row)$row['bulanan']=array_values($row['bulanan']);unset($row);
        return ['tahun'=>$year,'semester'=>$semester,'kelas'=>$klass,'rentang'=>['dari'=>$rangeFrom,'hingga'=>$rangeTo],'bulanan'=>array_values($months),'total'=>$total,'siswa'=>array_values($students)];
    }
}
