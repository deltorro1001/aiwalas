(function () {
  var components = window.academicComponentKeys();

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char];
    });
  }
  function normalize(value) { return String(value == null ? '' : value).trim().replace(/[.]0$/, ''); }
  function score(value) {
    if (value == null || String(value).trim() === '') return null;
    var parsed = Number(String(value).trim().replace(',', '.').replace(/[^0-9.-]/g, ''));
    return !isFinite(parsed) || parsed < 0 || parsed > 100 ? null : parsed;
  }
  function studentsList() { return window.students || []; }
  function subjectName() { var select = document.getElementById('teacherSubjectSelect'); return (select && select.value) || localStorage.getItem('aiwalas.teacher.subject') || 'Mapel'; }
  var remoteValues = {}, remoteSubject = null, requestVersion = 0;
  function readValues() { return JSON.parse(JSON.stringify(remoteValues)); }
  function saveValues(values, component) {
    if (!remoteSubject) return Promise.reject(new Error('Mata pelajaran belum tersedia.'));
    var selected = {}; studentsList().forEach(function(student){selected[normalize(student[1])] = score((values[normalize(student[1])] || {})[component]);});
    return authRequest('api/akademik', {method:'POST',body:JSON.stringify({kelas_id:window.activeClassId,semester:window.activeSemester||'Ganjil',mata_pelajaran_id:remoteSubject.id,komponen:component,values:selected})}).then(function(){remoteValues=values;});
  }
  function activeComponents(values) {
    return components.filter(function (component) {
      return Object.keys(values).some(function (nis) {
        return score((values[nis] || {})[component]) !== null;
      });
    });
  }
  function calculate(row) { return window.academicGradeSummary(row); }
  function visibleColumns(values) { return window.academicGradeColumns(values); }
  function renderTable(values) {
    var columns = visibleColumns(values);
    if (!columns.length) return '';
    var rows = studentsList().map(function (student) {
      var scores = values[normalize(student[1])] || {};
      var calculated = calculate(scores);
      return '<tr><td class="score-name"><strong>' + esc(student[0]) + '</strong><small>NIS: ' + esc(student[1]) + '</small></td>' +
        columns.map(function (column) {
          var value = column === 'Rerata UH' ? calculated.average
            : column === 'Nilai Raport' ? calculated.report : score(scores[column]);
          return '<td class="'+window.academicGradeClass(value)+'">' + (value === null ? '&mdash;' : esc(Math.round(value))) + '</td>';
        }).join('') + '</tr>';
    }).join('');
    return '<section class="panel table-panel"><div class="panel-head"><div><h2>Rekap Nilai</h2><p>Kolom tampil sesuai komponen yang sudah disimpan.</p></div><span class="pill teal">' + studentsList().length + ' siswa</span></div>' +
      '<div class="score-sheet-wrap assessment-table-wrap"><table class="score-sheet assessment-table"><thead><tr><th>Nama Siswa</th>' +
      columns.map(function (column) {
        var action=window.currentRole==='teacher'&&components.indexOf(column)>=0?'<button type="button" class="assessment-component-delete" data-delete-component="'+esc(column)+'" aria-label="Hapus komponen '+esc(window.academicComponentLabel(column))+'">Hapus</button>':'';
        return '<th>' + esc(window.academicComponentLabel(column)) + (action?'<br>'+action:'') + '</th>';
      }).join('') +
      '</tr></thead><tbody>' + rows + '</tbody></table></div></section>';
  }
  function downloadTemplate() {
    var rows = [['NIS', 'Nama Siswa'].concat(components.map(window.academicComponentLabel))].concat(studentsList().map(function (student) {
      return [student[1], student[0]].concat(components.map(function () { return ''; }));
    }));
    if (!window.XLSX) { toast('Pembuat Excel belum tersedia. Muat ulang halaman lalu coba lagi.'); return; }
    try {
      var workbook = XLSX.utils.book_new();
      var sheet = XLSX.utils.aoa_to_sheet(rows);
      sheet['!cols'] = [{ wch: 14 }, { wch: 34 }].concat(components.map(function () { return { wch: 10 }; }));
      Object.keys(sheet).forEach(function (address) { if (address.charAt(0) !== '!') sheet[address].s = { protection: { locked: false, hidden: false } }; });
      XLSX.utils.book_append_sheet(workbook, sheet, 'Template Nilai');
      var bytes = XLSX.write(workbook, { bookType: 'xlsx', type: 'array', cellStyles: true });
      var url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      var link = document.createElement('a');
      link.href = url;
      link.download = 'Template_Nilai_Aiwalas.xlsx';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      toast('Template siap diedit. Jika Excel menampilkan Protected View, klik Enable Editing.');
    } catch (error) { toast('Template gagal dibuat: ' + error.message); }
  }
  function readImport(file, component) {
    return file.arrayBuffer().then(function (buffer) {
      if (!window.XLSX) throw new Error('Pembaca Excel belum tersedia.');
      var workbook = XLSX.read(buffer, { type: 'array' });
      var bestRows = [];
      workbook.SheetNames.forEach(function (name) {
        var rows = XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, defval: '', raw: false });
        if (rows.length > bestRows.length) bestRows = rows;
      });
      if (!bestRows.length) throw new Error('File Excel kosong.');
      var headerName = function (value) { return String(value == null ? '' : value).replace(/[\uFEFF\u200B]/g, '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
      var headerIndex = bestRows.findIndex(function (row) {
        return row.some(function (cell) { var name = headerName(cell); return name === 'nis' || (name.indexOf('nis') >= 0 && name !== 'nisn'); });
      });
      if (headerIndex < 0) throw new Error('Template tidak memiliki kolom NIS.');
      var headers = bestRows[headerIndex].map(headerName);
      var nisIndex = headers.findIndex(function (name) { return name === 'nis' || (name.indexOf('nis') >= 0 && name !== 'nisn'); });
      var componentIndex = headers.indexOf(headerName(component));
      if (componentIndex < 0) throw new Error('Template tidak memiliki kolom ' + component + '.');
      var knownNis = {};
      studentsList().forEach(function (student) { knownNis[normalize(student[1])] = true; });
      var draft = {};
      var count = 0;
      bestRows.slice(headerIndex + 1).forEach(function (row) {
        var nis = normalize(row[nisIndex]);
        var value = score(row[componentIndex]);
        if (!knownNis[nis] || value === null) return;
        draft[nis] = Math.round(value);
        count++;
      });
      if (!count) throw new Error('Tidak ada nilai ' + component + ' yang cocok dengan NIS siswa.');
      return { draft: draft, count: count };
    });
  }
  function openInputModal() {
    ['assessmentFileInput','assessmentExcelFile','importAssessment','importAssessmentExcel'].forEach(function (id) { var old = document.getElementById(id); if (old) old.remove(); });
    var values = readValues();
    var draft = {};
    var selected = 'UH1';
    var html = '<form><label>Komponen Nilai<select id="assessmentComponent">' +
      components.map(function (component) { return '<option value="' + component + '">' + esc(window.academicComponentLabel(component)) + '</option>'; }).join('') +
      '</select></label><div class="assessment-import-toolbar"><button type="button" class="outline-btn" id="chooseAssessmentFile">Choose File</button>' +
      '<span id="assessmentFileName" class="stat-note">Belum ada file dipilih</span><input id="assessmentFile" type="file" accept=".xlsx,.xls" hidden></div>' +
      '<div class="score-sheet-wrap"><table class="score-sheet assessment-input-table"><thead><tr><th>Nama Siswa</th><th id="assessmentInputHeader">UH1</th></tr></thead><tbody>' +
      studentsList().map(function (student) {
        return '<tr><td class="score-name"><strong>' + esc(student[0]) + '</strong><small>NIS: ' + esc(student[1]) + '</small></td>' +
          '<td><input class="assessment-score" data-nis="' + esc(student[1]) + '" type="number" min="0" max="100" step="1"></td></tr>';
      }).join('') + '</tbody></table></div><p class="login-error" id="assessmentError"></p><div class="modal-actions">' +
      '<button type="button" class="filter-btn" id="cancelModal">Batal</button><button type="button" class="primary-btn" id="saveAssessmentValues">SAVE</button></div></form>';
    modal('Input Nilai', 'Pilih satu komponen, pilih template yang telah diisi, lalu tekan SAVE.', html);
    var select = document.getElementById('assessmentComponent');
    var fileInput = document.getElementById('assessmentFile');
    var fileName = document.getElementById('assessmentFileName');
    var errorBox = document.getElementById('assessmentError');
    function fillInputs(component) {
      document.getElementById('assessmentInputHeader').textContent = window.academicComponentLabel(component);
      document.querySelectorAll('.assessment-score').forEach(function (input) {
        var nis = normalize(input.dataset.nis);
        var value = Object.prototype.hasOwnProperty.call(draft, nis) ? draft[nis] : (values[nis] || {})[component];
        input.value = value == null ? '' : value;
      });
    }
    select.onchange = function () {
      selected = select.value;
      draft = {};
      fileInput.value = '';
      fileName.textContent = 'Belum ada file dipilih';
      errorBox.textContent = '';
      fillInputs(selected);
    };
    document.getElementById('chooseAssessmentFile').onclick = function () { fileInput.click(); };
    fileInput.onchange = function () {
      var file = fileInput.files && fileInput.files[0];
      if (!file) return;
      fileName.textContent = file.name;
      errorBox.textContent = '';
      readImport(file, selected).then(function (result) {
        draft = result.draft;
        fillInputs(selected);
        toast(result.count + ' nilai ' + selected + ' siap disimpan.');
      }).catch(function (error) {
        draft = {};
        errorBox.textContent = error.message;
        toast(error.message);
      });
    };
    document.getElementById('saveAssessmentValues').onclick = function () {
      if (Array.prototype.some.call(document.querySelectorAll('.assessment-score'),function(input){return input.validity.badInput || (input.value.trim()!=='' && score(input.value)===null)})) {errorBox.textContent='Nilai harus antara 0 dan 100.';return;}
      var saved = 0;
      document.querySelectorAll('.assessment-score').forEach(function (input) {
        var nis = normalize(input.dataset.nis);
        var value = score(input.value);
        if (!values[nis]) values[nis] = {};
        if (value === null) delete values[nis][selected];
        else { values[nis][selected] = Math.round(value); saved++; }
      });
      var button=this;button.disabled=true;
      saveValues(values, selected).then(function(){
      closeModal();
      renderAssessment();
      if (!document.querySelector('#pageContent .assessment-table') && activeComponents(values).length) { setTimeout(renderAssessment, 0); }
      toast(saved + ' nilai ' + selected + ' berhasil disimpan.');
      }).catch(function(error){errorBox.textContent=error.message;button.disabled=false;});
    };
    fillInputs(selected);
  }
  function drawAssessment() {
    var subjectSelect = document.getElementById('teacherSubjectSelect');
    var yearSelect = document.getElementById('academicYearSelect');
    var subject = subjectSelect ? subjectSelect.value : 'Mata Pelajaran';
    var year = yearSelect ? yearSelect.value : '2026-2027';
    var values = readValues();
    document.getElementById('pageContent').innerHTML = '<div class="page"><div class="page-heading"><div><div class="eyebrow">AKTIVITAS KELAS</div>' +
      '<h1>Nilai ' + esc(subject) + '</h1><p>Input dan rekap nilai siswa - Tahun Ajaran ' + esc(year) + '</p></div>' +
      '<div class="assessment-page-actions"><button type="button" class="outline-btn" id="exportAssessmentTemplate">Export Template</button>' +
      '<button type="button" class="primary-btn" id="openAssessmentInput">Input Nilai</button></div></div>' + renderTable(values) + '</div>';
    var breadcrumb = document.getElementById('breadcrumbCurrent');
    if (breadcrumb) breadcrumb.textContent = 'Penilaian';
    document.querySelectorAll('.nav-item[data-page]').forEach(function (item) {
      item.classList.toggle('active', item.dataset.page === 'assessment');
    });
    document.getElementById('exportAssessmentTemplate').onclick = downloadTemplate;
    document.getElementById('openAssessmentInput').onclick = openInputModal;
    document.querySelectorAll('[data-delete-component]').forEach(function(button){
      button.onclick=function(){
        var component=button.dataset.deleteComponent,semester=window.activeSemester||'Ganjil',subject=window.academicSubjectLabel(remoteSubject.nama_mata_pelajaran);
        if(!window.confirm('Hapus seluruh nilai '+window.academicComponentLabel(component)+' untuk mata pelajaran '+subject+' pada semester '+semester+'? Nilai siswa pada komponen ini akan terhapus permanen.'))return;
        button.disabled=true;
        authRequest('api/akademik/komponen',{method:'DELETE',body:JSON.stringify({kelas_id:window.activeClassId,semester:semester,mata_pelajaran_id:remoteSubject.id,komponen:component})})
          .then(function(result){toast(result.message||'Komponen nilai berhasil dihapus.');renderAssessment()})
          .catch(function(error){button.disabled=false;toast(error.message||'Komponen nilai gagal dihapus.')});
      };
    });
  }
  function renderAssessment() {
    var version=++requestVersion, classId=window.activeClassId, semester=window.activeSemester||'Ganjil';
    document.getElementById('pageContent').innerHTML='<p class="stat-note">Memuat nilai dari database...</p>';
    authRequest('api/akademik?kelas_id='+classId+'&semester='+encodeURIComponent(semester)).then(function(data){
      if(version!==requestVersion||window.page!=='assessment')return;
      var selected=subjectName(), token=window.academicSubjectKey;
      remoteSubject=(data.subjects||[]).find(function(s){return token(s.nama_mata_pelajaran)===token(selected)})||(data.subjects||[])[0];
      remoteValues={};(data.data||[]).filter(function(row){return remoteSubject&&Number(row.mata_pelajaran_id)===Number(remoteSubject.id)}).forEach(function(row){if(!remoteValues[row.nis])remoteValues[row.nis]={};remoteValues[row.nis][window.academicComponentKey(row.nama_komponen)]=Number(row.nilai)});
      drawAssessment();
      var heading=document.querySelector('#pageContent h1');if(heading)heading.textContent='Nilai '+(remoteSubject?window.academicSubjectLabel(remoteSubject.nama_mata_pelajaran):'—');
      document.getElementById('openAssessmentInput').disabled=!remoteSubject;
    }).catch(function(error){if(version===requestVersion&&window.page==='assessment')document.getElementById('pageContent').textContent=error.message;});
  }
  window.renderAssessmentPage = renderAssessment;
  window.AIWalasPages = window.AIWalasPages || {};
  window.AIWalasPages.assessment = renderAssessment;
})();
