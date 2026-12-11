(function(){
  'use strict';
  var reportData=null,loading=false,loadedKey='',original=window.bindReportActions;
  function esc(value){return window.escapeHtml(String(value==null?'':value))}
  function semester(){return window.activeSemester||'Ganjil'}
  function key(value){return window.academicSubjectKey?window.academicSubjectKey(value):String(value||'').toLowerCase().replace(/[^a-z0-9]/g,'')}
  function apiReport(){
    var classId=window.activeClassId||0,term=semester(),context=String((window.currentUser||{}).id)+':'+classId+':'+term;
    if(loading||loadedKey===context)return;
    loading=true;
    authRequest('api/laporan?kelas_id='+encodeURIComponent(classId)+'&semester='+encodeURIComponent(term),{cache:'no-store'}).then(function(result){
      if(context!==String((window.currentUser||{}).id)+':'+(window.activeClassId||0)+':'+semester())return;reportData=result.data||{};window.reportAttendanceByNis={};(reportData.siswa||[]).forEach(function(row){window.reportAttendanceByNis[String(row.nis).trim().replace(/[.]0$/,'')]={sakit:Number(row.sakit)||0,izin:Number(row.izin)||0,alpha:Number(row.alpha)||0,terlambat:Number(row.terlambat)||0}});loadedKey=context;enhance();if(window.page==='reports'&&typeof window.render==='function')window.render();
    }).catch(function(error){toast(error.message||'Data laporan gagal dimuat.')}).finally(function(){loading=false;if(window.page==='reports'&&context!==String((window.currentUser||{}).id)+':'+(window.activeClassId||0)+':'+semester())apiReport()});
  }
  function findSubject(name){var rows=reportData&&reportData.mata_pelajaran||[],wanted=[name],defs=window.reportSubjects||[];var def=defs.find(function(item){return key(item[0])===key(name)||key(item[1])===key(name)});if(def)wanted.push(def[0],def[1]);var ids=wanted.map(key);return rows.find(function(row){return ids.indexOf(key(row.nama_mata_pelajaran))>=0})}
  function ensureEditButton(){
    var actions=document.querySelector('.report-page .report-actions');if(!actions||document.getElementById('editReportData'))return;
    var button=document.createElement('button');button.type='button';button.id='editReportData';button.className='outline-btn report-edit-toolbar';button.textContent='Edit';actions.appendChild(button);
  }
  function enhance(){
    if(window.currentRole!=='walas'||window.page!=='reports'||!reportData)return;
    var daya=document.querySelector('#reportDaya .report-table'),walas=document.querySelector('#reportWalas .report-table');
    if(daya){
      Array.prototype.forEach.call(daya.tBodies[0].rows,function(row){
        if(row.cells.length<9)return;
        var subject=findSubject(row.cells[1].textContent.trim());if(!subject)return;
        if(subject.laporan_kurikulum_id){row.cells[6].textContent=subject.elemen_rencana||'';row.cells[7].textContent=subject.elemen_terlaksana||'';row.cells[8].textContent='100%';}
      });
    }
    if(walas){
      walas.querySelectorAll('.report-edit-action,[data-report-action-head]').forEach(function(node){node.remove()});
    }
    if(daya)daya.querySelectorAll('.report-edit-action,[data-report-action-head]').forEach(function(node){node.remove()});
    ensureEditButton();
  }
  function openCurriculum(){
    var subjects=reportData&&reportData.mata_pelajaran||[];if(!subjects.length)return;
    var options=subjects.map(function(subject){return '<option value="'+esc(subject.id)+'">'+esc(subject.nama_mata_pelajaran)+'</option>'}).join('');
    var rangeKey='aiwalas.report.attendance.'+(window.activeClassId||0)+'.'+semester(),savedRange=null;try{savedRange=JSON.parse(localStorage.getItem(rangeKey)||'null')}catch(error){}var today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),rangeFrom=savedRange&&savedRange.from||'2026-07-13',rangeTo=savedRange&&savedRange.to||today;
    var html='<form><label>Mata Pelajaran<select id="reportSubjectSelect">'+options+'</select></label><label>Elemen Rencana<input id="report-elemen_rencana" type="number" min="0" step="1" required></label><label>Elemen Terlaksana<input id="report-elemen_terlaksana" type="number" min="0" step="1" required></label><p class="stat-note">Pilih mata pelajaran, lalu masukkan jumlah elemen rencana dan terlaksana.</p><section class="report-attendance-range-edit"><strong>Rekap Absen</strong><p class="stat-note">Tentukan periode untuk menghitung jumlah sakit, izin, dan alpha pada laporan.</p><div class="report-attendance-range-fields"><label>Dari tanggal<input id="reportAttendanceFrom" type="date" value="'+esc(rangeFrom)+'"></label><label>Hingga tanggal<input id="reportAttendanceTo" type="date" value="'+esc(rangeTo)+'"></label></div><button type="button" class="outline-btn" id="applyReportAttendanceRange">Terapkan Rekap Absen</button></section><div class="modal-actions"><button type="button" class="filter-btn" id="cancelModal">Batal</button><button type="button" class="primary-btn" id="saveReportCurriculum">Simpan</button></div></form>';
    modal('Edit Laporan Wali Kelas','Elemen kurikulum per mata pelajaran',html);
    var select=document.getElementById('reportSubjectSelect');
    function syncFields(){var subject=subjects.find(function(row){return String(row.id)===select.value}),tableRow=Array.prototype.find.call((document.querySelector('#reportDaya .report-table tbody')||{}).rows||[],function(row){return key(row.cells[1]&&row.cells[1].textContent.trim())===key(subject&&subject.nama_mata_pelajaran)});document.getElementById('report-elemen_rencana').value=subject&&subject.laporan_kurikulum_id?subject.elemen_rencana||0:tableRow?parseInt(tableRow.cells[6].textContent,10)||0:0;document.getElementById('report-elemen_terlaksana').value=subject&&subject.laporan_kurikulum_id?subject.elemen_terlaksana||0:tableRow?parseInt(tableRow.cells[7].textContent,10)||0:0}
    select.onchange=syncFields;syncFields();
    document.getElementById('applyReportAttendanceRange').onclick=function(){var apply=this,from=document.getElementById('reportAttendanceFrom').value,to=document.getElementById('reportAttendanceTo').value;if(!from||!to||from>to){toast('Tanggal mulai dan tanggal akhir harus valid.');return}apply.disabled=true;authRequest('api/laporan/absensi?kelas_id='+encodeURIComponent(window.activeClassId)+'&tanggal_mulai='+encodeURIComponent(from)+'&tanggal_selesai='+encodeURIComponent(to),{cache:'no-store'}).then(function(result){var byNis={};((result.data&&result.data.siswa)||[]).forEach(function(row){byNis[String(row.nis).trim().replace(/[.]0$/,'')]={sakit:Number(row.sakit)||0,izin:Number(row.izin)||0,alpha:Number(row.alpha)||0,terlambat:Number(row.terlambat)||0}});localStorage.setItem(rangeKey,JSON.stringify({from:from,to:to,byNis:byNis}));closeModal();if(window.AIWalasPages&&window.AIWalasPages.reports)window.AIWalasPages.reports();else window.render();toast('Rekap absensi '+from+' hingga '+to+' diterapkan pada laporan.')}).catch(function(error){apply.disabled=false;toast(error.message||'Rekap absensi gagal dimuat.')})};
    document.getElementById('saveReportCurriculum').onclick=function(){
      var save=this,subject=subjects.find(function(row){return String(row.id)===select.value}),planned=document.getElementById('report-elemen_rencana').value,done=document.getElementById('report-elemen_terlaksana').value;if(!subject||planned===''||done===''||Number(planned)<0||Number(done)<0){toast('Pilih mata pelajaran dan isi angka elemen yang valid.');return}save.disabled=true;
      authRequest('api/laporan/kurikulum',{method:'PUT',body:JSON.stringify({kelas_id:window.activeClassId,semester:semester(),mata_pelajaran_id:subject.id,elemen_rencana:planned,elemen_terlaksana:done,target_kurikulum:'100%'})})
        .then(function(result){closeModal();reportData=null;loadedKey='';toast(result.message||'Data laporan tersimpan.');apiReport()})
        .catch(function(error){save.disabled=false;toast(error.message||'Data laporan gagal disimpan.')});
    };
  }
  function openGradeEditor(button){
    var classId=window.activeClassId,term=semester(),subjectId=Number(button.dataset.subjectId),fixedNis=button.dataset.studentNis||'',subjectName=button.dataset.subjectName,studentName=button.dataset.studentName||'';
    authRequest('api/akademik?kelas_id='+encodeURIComponent(classId)+'&semester='+encodeURIComponent(term),{cache:'no-store'}).then(function(data){
      var subject=(data.subjects||[]).find(function(row){return Number(row.id)===subjectId});if(!subject)throw new Error('Mata pelajaran tidak dapat diakses.');
      var components=window.academicComponentKeys(),valuesByNis={},studentsByNis={};(window.students||[]).forEach(function(student){studentsByNis[String(student[1]).trim().replace(/[.]0$/,'')]=student[0]});
      (data.data||[]).filter(function(row){return Number(row.mata_pelajaran_id)===subjectId}).forEach(function(row){var rowNis=String(row.nis).trim().replace(/[.]0$/,'');if(!valuesByNis[rowNis])valuesByNis[rowNis]={};valuesByNis[rowNis][window.academicComponentKey(row.nama_komponen)]=Number(row.nilai)});
      var activeNis=fixedNis||String((window.students||[])[0]&&window.students[0][1]||'').trim().replace(/[.]0$/,'');
      function componentInputs(){var values=valuesByNis[activeNis]||{};return components.map(function(component){var value=values[component];return '<label>'+esc(window.academicComponentLabel(component))+'<input type="number" min="0" max="100" step="0.01" data-grade-component="'+esc(component)+'" value="'+(value===undefined?'':esc(value))+'"></label>'}).join('')}
      var chooser=fixedNis?'':'<label>Pilih Siswa<select id="reportGradeStudent">'+(window.students||[]).map(function(student){var id=String(student[1]).trim().replace(/[.]0$/,'');return '<option value="'+esc(id)+'"'+(id===activeNis?' selected':'')+'>'+esc(student[0])+' · '+esc(student[1])+'</option>'}).join('')+'</select></label>';
      var html='<form>'+chooser+'<p class="stat-note">Ubah nilai komponen untuk '+(fixedNis?esc(studentName)+' · ':'siswa terpilih · ')+esc(subjectName)+'. Kosongkan komponen yang ingin dihapus.</p><div class="report-grade-edit-grid">'+componentInputs()+'</div><p id="reportGradeEditError" class="login-error"></p><div class="modal-actions"><button type="button" class="filter-btn" id="cancelModal">Batal</button><button type="button" class="primary-btn" id="saveReportGrade">Simpan Nilai</button></div></form>';
      modal('Edit Nilai Siswa',esc(studentName||'Pilih Siswa')+' · '+esc(subjectName)+' · '+esc(term),html);
      var chooserElement=document.getElementById('reportGradeStudent');if(chooserElement)chooserElement.onchange=function(){activeNis=this.value;document.querySelector('.report-grade-edit-grid').innerHTML=componentInputs()};
      document.getElementById('saveReportGrade').onclick=function(){
        var save=this,inputs=Array.prototype.slice.call(document.querySelectorAll('[data-grade-component]')),values=valuesByNis[activeNis]||{},changed=inputs.filter(function(input){var before=values[input.dataset.gradeComponent],after=input.value.trim()===''?null:Number(input.value);return after!==(before===undefined?null:before)});
        if(inputs.some(function(input){return input.value.trim()!==''&&(!isFinite(Number(input.value))||Number(input.value)<0||Number(input.value)>100)})){document.getElementById('reportGradeEditError').textContent='Nilai harus berada di antara 0 dan 100.';return}
        if(!changed.length){closeModal();return}
        save.disabled=true;var chain=Promise.resolve();
        changed.forEach(function(input){chain=chain.then(function(){var value=input.value.trim()===''?null:Number(input.value);return authRequest('api/akademik',{method:'POST',body:JSON.stringify({kelas_id:classId,semester:term,mata_pelajaran_id:subjectId,komponen:input.dataset.gradeComponent,values:(function(){var row={};row[activeNis]=value;return row})()})})})});
        chain.then(function(){closeModal();toast('Nilai berhasil diperbarui.');if(window.AIWalasPages&&window.AIWalasPages.reports)window.AIWalasPages.reports();else window.render()}).catch(function(error){save.disabled=false;document.getElementById('reportGradeEditError').textContent=error.message||'Nilai gagal disimpan.'});
      };
    }).catch(function(error){toast(error.message||'Nilai gagal dimuat.')});
  }
  document.addEventListener('click',function(event){var edit=event.target.closest&&event.target.closest('#editReportData');if(edit){openCurriculum();return}var grade=event.target.closest&&event.target.closest('[data-report-grade-edit]');if(grade)openGradeEditor(grade)});
  document.addEventListener('click',function(event){if(event.target.closest&&event.target.closest('[data-report-tab]'))setTimeout(enhance,0)});
  window.bindReportActions=function(){if(typeof original==='function')original.apply(this,arguments);setTimeout(apiReport,0);setTimeout(enhance,30)};
  if(window.MutationObserver){var root=document.getElementById('pageContent');if(root)new MutationObserver(function(){if(window.page==='reports'){setTimeout(apiReport,0);setTimeout(enhance,30)}}).observe(root,{childList:true,subtree:true})}
  window.addEventListener('aiwalas:class-changed',function(){reportData=null;loadedKey=''});
})();
