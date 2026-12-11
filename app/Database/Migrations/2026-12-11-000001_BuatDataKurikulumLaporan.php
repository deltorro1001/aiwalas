<?php
namespace App\Database\Migrations;

use CodeIgniter\Database\Migration;

class BuatDataKurikulumLaporan extends Migration
{
    public function up()
    {
        $this->db->query("CREATE TABLE laporan_kurikulum (
            id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            kelas_id INT UNSIGNED NOT NULL,
            mata_pelajaran_id INT UNSIGNED NOT NULL,
            semester ENUM('Ganjil','Genap') NOT NULL DEFAULT 'Ganjil',
            elemen_rencana TEXT NULL,
            elemen_terlaksana TEXT NULL,
            target_kurikulum VARCHAR(100) NULL,
            diperbarui_oleh INT UNSIGNED NOT NULL,
            diperbarui_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY unik_laporan_kurikulum (kelas_id,mata_pelajaran_id,semester),
            CONSTRAINT fk_laporan_kurikulum_kelas FOREIGN KEY (kelas_id) REFERENCES kelas(id) ON DELETE CASCADE,
            CONSTRAINT fk_laporan_kurikulum_mapel FOREIGN KEY (mata_pelajaran_id) REFERENCES mata_pelajaran(id) ON DELETE CASCADE,
            CONSTRAINT fk_laporan_kurikulum_pengguna FOREIGN KEY (diperbarui_oleh) REFERENCES pengguna(id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    }

    public function down()
    {
        $this->forge->dropTable('laporan_kurikulum', true);
    }
}
