(() => {
  const data = window.DONES_TEST_DATA;
  if (!data) {
    throw new Error("No se pudieron cargar las preguntas del test.");
  }
  const totalQuestions =
    data.sections.reduce((total, section) => total + section.questions.length, 0) +
    data.observers.reduce((total, section) => total + section.questions.length, 0);
  const allSections = [...data.sections, ...data.observers];
  const answers = new Map();
  const introPanel = document.querySelector("#intro-panel");
  const surveyPanel = document.querySelector("#survey-panel");
  const resultsPanel = document.querySelector("#results-panel");
  const homeButton = document.querySelector("#home-button");
  const identityForm = document.querySelector("#identity-form");
  const resumeButton = document.querySelector("#resume-button");
  const viewResultsButton = document.querySelector("#view-results-button");
  const shareImageButton = document.querySelector("#share-image-button");
  const storageStatus = document.querySelector("#storage-status");
  const surveyStorageStatus = document.querySelector("#survey-storage-status");
  const exportStatus = document.querySelector("#export-status");
  const observerFileStatus = document.querySelector("#observer-file-status");
  const observerTools = document.querySelector(".observer-tools");
  const observerToolGroupsContainer = document.querySelector(".observer-tool-groups");
  const observerToolGroups = data.observers.map((_, index) =>
    document.querySelector(`#observer-tool-group-${data.sections.length + index + 1}`),
  );
  const observerFileInputs = data.observers.map((_, index) =>
    document.querySelector(`#observer-${data.sections.length + index + 1}-file-input`),
  );
  const observerExportButtons = data.observers.map((_, index) =>
    document.querySelector(`#export-observer-${data.sections.length + index + 1}-button`),
  );
  const observerImportButtons = data.observers.map((_, index) =>
    document.querySelector(`#import-observer-${data.sections.length + index + 1}-button`),
  );
  const sectionNavigation = document.querySelector("#section-navigation");
  const sectionContent = document.querySelector("#section-content");
  const sectionError = document.querySelector("#section-error");
  const observerEmptyDialog = document.querySelector("#observer-empty-dialog");
  const restartConfirmationDialog = document.querySelector("#restart-confirmation-dialog");
  const overallCount = document.querySelector("#overall-count");
  const overallProgressBar = document.querySelector("#overall-progress-bar");
  const sectionCount = document.querySelector("#section-count");
  const backButton = document.querySelector("#back-button");
  const nextButton = document.querySelector("#next-button");
  const resultCount = document.querySelector("#result-count");
  const manifestResults = document.querySelector("#manifest-results");
  const latentResults = document.querySelector("#latent-results");
  const scoreTableBody = document.querySelector("#score-table-body");
  const scoreDetails = document.querySelector(".score-details");
  const firstNameInput = identityForm.elements.namedItem("firstName");
  const lastNameInput = identityForm.elements.namedItem("lastName");
  const startButton = identityForm.querySelector('button[type="submit"]');
  let currentSectionIndex = 0;
  let identity = { firstName: "", lastName: "" };
  let computedResults = [];

  const legacyStorageKey = "redencion-test-dones-v1";
  const storagePrefix = "redencion-test-dones-v2";
  const observerWorkbookNames = data.observers.map(
    (_, index) => `evaluacion-seccion-${data.sections.length + index + 1}.xlsx`,
  );

  function normalizeName(value) {
    return value.trim().toLocaleLowerCase("es").replace(/\s+/g, " ");
  }

  function getDisplayName() {
    return [identity.firstName, identity.lastName].filter(Boolean).join(" ");
  }

  function getResultFileBaseName() {
    const name = getDisplayName()
      .normalize("NFC")
      .replace(/[<>:"\/\\|?*\u0000-\u001f\u007f]/g, " ")
      .trim()
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^[.-]+|[.-]+$/g, "");
    return `Resultado-Test-de-dones${name ? `-${name}` : ""}`;
  }

  function getResultFileName() {
    return `${getResultFileBaseName()}.png`;
  }

  function getIdentityKey(person = identity) {
    const name = `${normalizeName(person.firstName)} ${normalizeName(person.lastName)}`.trim();
    return encodeURIComponent(name);
  }

  function getProgressKey(person = identity) {
    return `${storagePrefix}:progress:${getIdentityKey(person)}`;
  }

  function getResultKey(person = identity) {
    return `${storagePrefix}:result:${getIdentityKey(person)}`;
  }

  function isValidState(state) {
    return state?.version === 1 && Array.isArray(state.answers);
  }

  function readState(key) {
    try {
      const saved = localStorage.getItem(key);
      if (!saved) return null;
      const state = JSON.parse(saved);
      return isValidState(state) ? state : null;
    } catch (error) {
      setStorageError("No se pudieron leer los datos guardados en este navegador.");
      return null;
    }
  }

  function answerKey(section, questionId) {
    return `${section.id}:${questionId}`;
  }

  function getSectionAnswerCount(section) {
    return section.questions.filter((question) =>
      answers.has(answerKey(section, question.id)),
    ).length;
  }

  function updateProgress() {
    const answered = allSections.reduce(
      (total, section) => total + getSectionAnswerCount(section),
      0,
    );
    overallCount.textContent = `${answered} de ${totalQuestions} respuestas`;
    overallProgressBar.style.width = `${(answered / totalQuestions) * 100}%`;
    updateNavigation();
  }

  function updateNavigation() {
    [...sectionNavigation.children].forEach((button, index) => {
      const section = allSections[index];
      const isComplete = getSectionAnswerCount(section) === section.questions.length;
      button.classList.toggle("is-complete", isComplete);
      if (index === currentSectionIndex) {
        button.setAttribute("aria-current", "step");
      } else {
        button.removeAttribute("aria-current");
      }
      button.setAttribute(
        "aria-label",
        `Sección ${index + 1}: ${section.title}${isComplete ? ", completada" : ""}`,
      );
    });
  }

  function buildNavigation() {
    sectionNavigation.replaceChildren();
    allSections.forEach((section, index) => {
      const button = document.createElement("button");
      button.className = "step-button";
      button.type = "button";
      button.textContent = String(index + 1);
      button.addEventListener("click", () => renderSection(index));
      sectionNavigation.append(button);
    });
  }

  function makeQuestionCard(section, question, scale) {
    const fieldset = document.createElement("fieldset");
    fieldset.className = "question-card";
    fieldset.dataset.questionKey = answerKey(section, question.id);

    const legend = document.createElement("legend");
    const number = document.createElement("span");
    number.className = "question-number";
    number.textContent = question.id;
    const prompt = document.createElement("span");
    prompt.textContent = question.text;
    legend.append(number, prompt);
    fieldset.append(legend);

    const options = document.createElement("div");
    options.className = "answer-options";
    const name = `answer-${section.id}-${question.id}`;
    const key = answerKey(section, question.id);
    const mobileSelect = document.createElement("select");
    mobileSelect.className = "mobile-answer-select";
    mobileSelect.setAttribute(
      "aria-label",
      `Selecciona una respuesta para la pregunta ${question.id}`,
    );
    mobileSelect.required = true;
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Selecciona una respuesta";
    placeholder.disabled = true;
    mobileSelect.append(placeholder);

    scale.forEach((option) => {
      const selectOption = document.createElement("option");
      selectOption.value = String(option.value);
      selectOption.textContent = `${option.value} · ${option.label}`;
      mobileSelect.append(selectOption);
    });
    const savedAnswer = answers.get(key);
    mobileSelect.value = savedAnswer === undefined ? "" : String(savedAnswer);

    const recordAnswer = (value) => {
      const numericValue = Number(value);
      answers.set(key, numericValue);
      mobileSelect.value = String(numericValue);
      options.querySelectorAll('input[type="radio"]').forEach((input) => {
        input.checked = input.value === String(numericValue);
      });
      saveProgress();
      fieldset.classList.remove("is-missing");
      updateProgress();
      sectionCount.textContent =
        `${getSectionAnswerCount(section)} de ${section.questions.length} respondidas`;
    };

    mobileSelect.addEventListener("change", () => {
      if (mobileSelect.value !== "") recordAnswer(mobileSelect.value);
    });

    scale.forEach((option) => {
      const label = document.createElement("label");
      label.className = "answer-option";
      const input = document.createElement("input");
      input.type = "radio";
      input.name = name;
      input.value = String(option.value);
      input.required = true;
      input.checked = savedAnswer === option.value;
      input.addEventListener("change", () => recordAnswer(option.value));

      const choice = document.createElement("span");
      const value = document.createElement("strong");
      value.textContent = String(option.value);
      const text = document.createElement("span");
      text.textContent = option.label;
      choice.append(value, text);
      label.append(input, choice);
      options.append(label);
    });

    fieldset.append(options, mobileSelect);
    return fieldset;
  }

  function renderSection(index) {
    currentSectionIndex = index;
    const section = allSections[index];
    const isObserver = index >= data.sections.length;
    const observerIndex = index - data.sections.length;
    const scale = isObserver ? data.observerScale : data.scale;
    observerTools.hidden = !isObserver;
    observerToolGroupsContainer.classList.toggle("is-single-observer", isObserver);
    observerToolGroups.forEach((group, groupIndex) => {
      group.hidden = !isObserver || groupIndex !== observerIndex;
    });
    setObserverFileStatus("");
    sectionContent.classList.toggle("is-observer-section", isObserver);
    const heading = document.createElement("div");
    heading.className = "section-heading";
    const title = document.createElement("h1");
    title.textContent = section.title;
    const description = document.createElement("p");
    if (isObserver && index === data.sections.length) {
      description.textContent =
        "Una persona cercana que conozca bien a quien realiza el test debe completar esta evaluación, no quien lo está realizando.";
    } else if (isObserver) {
      description.textContent =
        "Una segunda persona cercana que conozca bien a quien realiza el test debe completar esta evaluación. Si no consigues a otra persona, deja esta sección vacía; al continuar, se repetirán las respuestas de la sección 7.";
    } else {
      description.textContent = `Sección personal ${index + 1} de 6 · Responde según tu experiencia.`;
    }
    heading.append(title, description);

    sectionContent.replaceChildren(heading);
    if (isObserver) {
      sectionContent.append(observerTools);
    }

    const list = document.createElement("div");
    list.className = "question-list";
    section.questions.forEach((question) => {
      list.append(makeQuestionCard(section, question, scale));
    });
    sectionContent.append(list);

    const backLabel = index === 0 ? "Editar nombre" : "Anterior";
    const nextIsResults = index === allSections.length - 1;
    const nextLabel = nextIsResults ? "Ver resultados" : "Siguiente";
    backButton.querySelector(".action-button-label").textContent = backLabel;
    backButton.setAttribute("aria-label", backLabel);
    nextButton.querySelector(".action-button-label").textContent = nextLabel;
    nextButton.setAttribute("aria-label", nextLabel);
    nextButton.classList.toggle("is-results", nextIsResults);
    sectionCount.textContent =
      `${getSectionAnswerCount(section)} de ${section.questions.length} respondidas`;
    sectionError.hidden = true;
    updateNavigation();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function validateCurrentSection() {
    const section = allSections[currentSectionIndex];
    const missing = section.questions.filter(
      (question) => !answers.has(answerKey(section, question.id)),
    );
    sectionContent.querySelectorAll(".question-card").forEach((card) => {
      card.classList.toggle("is-missing", !answers.has(card.dataset.questionKey));
    });
    if (missing.length) {
      sectionError.textContent =
        `Faltan ${missing.length} respuestas en esta sección. Completa las preguntas marcadas para continuar.`;
      sectionError.hidden = false;
      sectionContent
        .querySelector(".question-card.is-missing input")
        ?.focus({ preventScroll: true });
      return false;
    }
    sectionError.hidden = true;
    return true;
  }

  function getProfileIndicator(entries, rawScore) {
    const match = entries.find((entry) => entry.score >= rawScore);
    if (match) return match.indicator;
    return entries.at(-1)?.indicator ?? null;
  }

  function calculateResults() {
    const selfSections = data.sections;
    computedResults = data.gifts.map((gift) => {
      const values = gift.questionIds.map((questionId, index) => {
        const section = index < 6 ? selfSections[index] : data.observers[index - 6];
        const value = answers.get(answerKey(section, questionId));
        if (value === undefined) {
          throw new Error(`Falta la respuesta para ${gift.name}, pregunta ${questionId}.`);
        }
        return value;
      });
      const rawManifest = values.reduce((sum, value) => sum + value, 0);
      const rawLatent = values[1] + values[3] + values[5];
      return {
        name: gift.name,
        rawManifest,
        rawLatent,
        manifest: getProfileIndicator(gift.manifest, rawManifest),
        latent: getProfileIndicator(gift.latent, rawLatent),
      };
    });
  }

  function appendResultCards(list, rows, type) {
    list.replaceChildren();
    rows.forEach((row, index) => {
      const item = document.createElement("li");
      item.className = "result-card";
      const rank = document.createElement("span");
      rank.className = "result-rank";
      rank.textContent = String(index + 1);
      const name = document.createElement("span");
      name.className = "result-name";
      name.textContent = row.name;
      const score = document.createElement("span");
      score.className = "result-score";
      score.append(document.createTextNode(String(row[type])));
      const raw = document.createElement("span");
      raw.className = "result-raw";
      raw.textContent = `Suma ${type === "manifest" ? "A" : "B"}: ${row[type === "manifest" ? "rawManifest" : "rawLatent"]}`;
      score.append(raw);
      item.append(rank, name, score);
      list.append(item);
    });
  }

  function renderResults() {
    const count = Number(resultCount.value);
    const { selectedManifest, selectedLatent } = getRankedResults(count);
    appendResultCards(manifestResults, selectedManifest, "manifest");
    appendResultCards(latentResults, selectedLatent, "latent");

    scoreTableBody.replaceChildren();
    computedResults.forEach((row) => {
      const tr = document.createElement("tr");
      [row.name, row.rawManifest, row.manifest, row.rawLatent, row.latent].forEach((value) => {
        const td = document.createElement("td");
        td.textContent = String(value);
        tr.append(td);
      });
      scoreTableBody.append(tr);
    });
  }

  function displayResults(greeting) {
    document.querySelector("#results-greeting").textContent = greeting;
    document.querySelector("#print-results-name").textContent = greeting;
    renderResults();
    surveyPanel.hidden = true;
    introPanel.hidden = true;
    resultsPanel.hidden = false;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function showResults() {
    calculateResults();
    saveCompletedResult();
    displayResults(`${getDisplayName()}, aquí está el resumen de tu perfil.`);
  }

  function startSurvey() {
    document.querySelector("#identity-summary").textContent = getDisplayName();
    introPanel.hidden = true;
    resultsPanel.hidden = true;
    surveyPanel.hidden = false;
    buildNavigation();
    const firstIncomplete = allSections.findIndex(
      (section) => getSectionAnswerCount(section) !== section.questions.length,
    );
    renderSection(firstIncomplete === -1 ? 0 : firstIncomplete);
  }

  function setStorageError(message) {
    storageStatus.textContent = message;
    storageStatus.hidden = false;
    surveyStorageStatus.textContent = message;
    surveyStorageStatus.hidden = false;
  }

  function saveProgress() {
    try {
      localStorage.setItem(
        getProgressKey(),
        JSON.stringify({
          version: 1,
          identity,
          answers: [...answers.entries()],
        }),
      );
      storageStatus.hidden = true;
      surveyStorageStatus.hidden = true;
      updateProfileActions();
      return true;
    } catch (error) {
      setStorageError(
        "No se pudo guardar el progreso en este navegador. Mantén esta página abierta para no perder las respuestas.",
      );
      return false;
    }
  }

  function setObserverFileStatus(message, isError = false) {
    observerFileStatus.textContent = message;
    observerFileStatus.classList.toggle("is-error", isError);
    observerFileStatus.hidden = !message;
  }

  function confirmDialog(dialog) {
    return new Promise((resolve) => {
      dialog.addEventListener(
        "close",
        () => resolve(dialog.returnValue === "continue"),
        { once: true },
      );
      dialog.showModal();
    });
  }

  function createObserverWorkbook(observerIndex) {
    const section = data.observers[observerIndex];
    return window.DONES_XLSX.createWorkbook(
      [{
        name: String(data.sections.length + observerIndex + 1),
        instructions: [
          ["Escala de respuestas"],
          ["4 = Muy bien"],
          ["3 = Bien"],
          ["2 = En algunas ocasiones"],
          ["1 = Apenas"],
          ["0 = En ningún caso"],
        ],
        headers: ["Código", "Afirmación", "Respuesta (0-4)"],
        rows: section.questions.map((question) => [
          question.id,
          question.text,
          answers.get(answerKey(section, question.id)) ?? "",
        ]),
      }],
    );
  }

  function readObserverSheet(sheet, section, sheetName) {
    if (!sheet) throw new Error(`Falta la hoja ${sheetName}.`);
    const headerRow = 8;
    const firstQuestionRow = headerRow + 1;
    const header = sheet.get(headerRow);
    if (
      header?.get("A") !== "Código" ||
      header.get("B") !== "Afirmación" ||
      header.get("C") !== "Respuesta (0-4)"
    ) {
      throw new Error(`La hoja ${sheetName} no tiene los encabezados esperados.`);
    }

    return section.questions.map((question, index) => {
      const row = sheet.get(index + firstQuestionRow);
      if (
        row?.get("A") !== question.id ||
        row.get("B") !== question.text
      ) {
        throw new Error(
          `La pregunta ${question.id} de la hoja ${sheetName} no coincide con este test.`,
        );
      }
      const rawValue = row.get("C")?.trim() ?? "";
      if (!rawValue) return null;
      const value = Number(rawValue);
      if (!Number.isInteger(value) || value < 0 || value > 4) {
        throw new Error(
          `La respuesta de la pregunta ${question.id} en la hoja ${sheetName} debe ser un número de 0 a 4.`,
        );
      }
      return value;
    });
  }

  async function importObserverWorkbook(file, observerIndex) {
    const section = data.observers[observerIndex];
    const sheetName = String(data.sections.length + observerIndex + 1);
    const expectedFileName = observerWorkbookNames[observerIndex];
    if (file.name !== expectedFileName) {
      throw new Error(`El archivo debe conservar exactamente este nombre: ${expectedFileName}`);
    }
    const workbook = await window.DONES_XLSX.readWorkbook(file);
    if (workbook.size !== 1 || !workbook.has(sheetName)) {
      throw new Error(`El archivo debe contener únicamente la hoja "${sheetName}".`);
    }
    const importedAnswers = readObserverSheet(workbook.get(sheetName), section, sheetName);

    section.questions.forEach((question, questionIndex) => {
      const key = answerKey(section, question.id);
      answers.delete(key);
      const value = importedAnswers[questionIndex];
      if (value !== null) answers.set(key, value);
    });
    const saved = saveProgress();
    updateProgress();
    if (currentSectionIndex === data.sections.length + observerIndex) {
      renderSection(currentSectionIndex);
    }
    const completed = importedAnswers.filter((value) => value !== null).length;
    setObserverFileStatus(
      saved
        ? `Se importaron ${completed} respuestas de la sección ${sheetName}.`
        : "Las respuestas se importaron, pero no se pudieron guardar en este navegador.",
      !saved,
    );
  }

  function exportObserverWorkbook(observerIndex) {
    const fileName = observerWorkbookNames[observerIndex];
    try {
      const workbook = createObserverWorkbook(observerIndex);
      const url = URL.createObjectURL(workbook);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setObserverFileStatus(`Se descargó ${fileName}.`);
    } catch (error) {
      setObserverFileStatus(`No se pudo exportar el archivo: ${error.message}`, true);
    }
  }

  function saveCompletedResult() {
    try {
      localStorage.setItem(
        getResultKey(),
        JSON.stringify({
          version: 1,
          identity,
          answers: [...answers.entries()],
        }),
      );
      updateProfileActions();
    } catch (error) {
      setStorageError("No se pudo guardar el resultado en este navegador.");
    }
  }

  function applyState(state) {
    if (!isValidState(state)) return false;
    identity = {
      firstName: typeof state.identity?.firstName === "string" ? state.identity.firstName : "",
      lastName: typeof state.identity?.lastName === "string" ? state.identity.lastName : "",
    };
    answers.clear();
    const validKeys = new Set(
      allSections.flatMap((section) =>
        section.questions.map((question) => answerKey(section, question.id)),
      ),
    );
    for (const entry of state.answers) {
      if (
        Array.isArray(entry) &&
        entry.length === 2 &&
        validKeys.has(entry[0]) &&
        Number.isInteger(entry[1]) &&
        data.scale.some((option) => option.value === entry[1])
      ) {
        answers.set(entry[0], entry[1]);
      }
    }
    firstNameInput.value = identity.firstName;
    lastNameInput.value = identity.lastName;
    updateProgress();
    return true;
  }

  function updateProfileActions() {
    const firstName = String(firstNameInput.value || "").trim();
    const lastName = String(lastNameInput.value || "").trim();
    if (!firstName) {
      viewResultsButton.hidden = true;
      resumeButton.hidden = true;
      startButton.hidden = false;
      startButton.textContent = "Comenzar el test";
      return;
    }
    const profile = { firstName, lastName };
    const completed = readState(getResultKey(profile));
    const progress = lastName ? readState(getProgressKey(profile)) : null;
    viewResultsButton.hidden = !completed;
    resumeButton.hidden =
      !progress || !progress.answers.length || progress.answers.length >= totalQuestions;
    startButton.hidden = !lastName;
    if (resumeButton.hidden) {
      startButton.textContent = "Comenzar el test";
    } else {
      resumeButton.textContent = `Continuar test guardado (${progress.answers.length} de ${totalQuestions})`;
      startButton.textContent = "Comenzar un test nuevo";
    }
  }

  function restoreLegacyProgress() {
    const state = readState(legacyStorageKey);
    if (!state) return false;
    if (!applyState(state) || !identity.firstName || !identity.lastName) return false;
    const complete = allSections.every(
      (section) => getSectionAnswerCount(section) === section.questions.length,
    );
    const saved = saveProgress();
    if (complete) saveCompletedResult();
    if (saved) {
      try {
        localStorage.removeItem(legacyStorageKey);
      } catch (error) {
        setStorageError("No se pudo finalizar la migración de las respuestas guardadas.");
      }
    }
    return true;
  }

  function loadSavedProgress(person) {
    const state = readState(getProgressKey(person));
    if (!state) return false;
    return applyState(state);
  }

  function showSavedResults() {
    const person = {
      firstName: String(firstNameInput.value || "").trim(),
      lastName: String(lastNameInput.value || "").trim(),
    };
    const state = readState(getResultKey(person));
    if (!state || !applyState(state)) {
      updateProfileActions();
      return;
    }
    calculateResults();
    displayResults(`${getDisplayName()}, aquí está el resumen de tu perfil.`);
  }

  function getRankedResults(count) {
    const sortedManifest = [...computedResults].sort((a, b) => b.manifest - a.manifest);
    const selectedManifest = sortedManifest.slice(0, count);
    const selectedManifestNames = new Set(selectedManifest.map((row) => row.name));
    const selectedLatent = computedResults
      .filter((row) => !selectedManifestNames.has(row.name))
      .sort((a, b) => b.latent - a.latent)
      .slice(0, count);
    return { selectedManifest, selectedLatent };
  }

  function loadImage(source) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(`No se pudo cargar la imagen ${source}.`));
      image.src = source;
    });
  }

  function roundedRectangle(context, x, y, width, height, radius) {
    context.beginPath();
    context.moveTo(x + radius, y);
    context.lineTo(x + width - radius, y);
    context.quadraticCurveTo(x + width, y, x + width, y + radius);
    context.lineTo(x + width, y + height - radius);
    context.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    context.lineTo(x + radius, y + height);
    context.quadraticCurveTo(x, y + height, x, y + height - radius);
    context.lineTo(x, y + radius);
    context.quadraticCurveTo(x, y, x + radius, y);
    context.closePath();
  }

  async function createResultsImage() {
      const [background, logo] = await Promise.all([
        loadImage("src/img/bg1.jpeg"),
        loadImage("src/img/lg.png"),
      ]);
      const canvas = document.createElement("canvas");
      canvas.width = 1600;
      canvas.height = 1120;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("El navegador no pudo preparar la imagen.");

      const scale = Math.max(canvas.width / background.width, canvas.height / background.height);
      const backgroundWidth = background.width * scale;
      const backgroundHeight = background.height * scale;
      context.drawImage(
        background,
        (canvas.width - backgroundWidth) / 2,
        (canvas.height - backgroundHeight) / 2,
        backgroundWidth,
        backgroundHeight,
      );
      context.fillStyle = "rgba(23, 21, 22, 0.58)";
      context.fillRect(0, 0, canvas.width, canvas.height);

      context.drawImage(logo, 78, 35, 62, 62);
      context.fillStyle = "#ffffff";
      context.font = "700 24px Segoe UI, Arial, sans-serif";
      context.fillText("Iglesia Redención", 157, 63);
      context.font = "16px Segoe UI, Arial, sans-serif";
      context.fillStyle = "#e2d9d5";
      context.fillText("Una iglesia que expresa a Cristo", 157, 89);

      roundedRectangle(context, 70, 130, 1460, 940, 18);
      context.fillStyle = "rgba(255, 253, 250, 0.97)";
      context.fill();
      context.strokeStyle = "rgba(255, 255, 255, 0.7)";
      context.lineWidth = 2;
      context.stroke();

      context.fillStyle = "#6b2733";
      context.font = "700 18px Segoe UI, Arial, sans-serif";
      context.fillText("TU PERFIL DE SERVICIO", 118, 190);
      context.font = "700 48px Segoe UI, Arial, sans-serif";
      context.fillText("Resultados del test", 118, 250);
      context.fillStyle = "#4f4848";
      context.font = "22px Segoe UI, Arial, sans-serif";
      context.fillText(document.querySelector("#results-greeting").textContent, 118, 295, 1340);

      roundedRectangle(context, 118, 327, 1364, 115, 10);
      context.fillStyle = "#fbf7ee";
      context.fill();
      context.strokeStyle = "#e8dfce";
      context.lineWidth = 1;
      context.stroke();
      context.fillStyle = "#50483d";
      context.font = "17px Segoe UI, Arial, sans-serif";
      context.fillText(
        "Estos resultados son una guía para la reflexión y el servicio.",
        145,
        370,
      );
      context.fillText(
        "Conversa sobre ellos con tus líderes y comunidad; no son una etiqueta ni sustituyen el acompañamiento pastoral.",
        145,
        400,
        1300,
      );

      const { selectedManifest, selectedLatent } = getRankedResults(Number(resultCount.value));
      const columns = [
        { x: 118, title: "Dones manifiestos", description: "Puntuación basada en tus respuestas y las dos evaluaciones.", rows: selectedManifest, type: "manifest" },
        { x: 817, title: "Dones latentes", description: "Secciones personales 2, 4 y 6; excluye los dones manifiestos seleccionados.", rows: selectedLatent, type: "latent" },
      ];
      for (const column of columns) {
        context.fillStyle = "#6b2733";
        context.font = "700 28px Segoe UI, Arial, sans-serif";
        context.fillText(column.title, column.x, 495);
        context.fillStyle = "#6b6262";
        context.font = "15px Segoe UI, Arial, sans-serif";
        context.fillText(column.description, column.x, 526, 650);
        column.rows.forEach((row, index) => {
          const y = 550 + index * 94;
          roundedRectangle(context, column.x, y, 650, 78, 8);
          context.fillStyle = "#ffffff";
          context.fill();
          context.strokeStyle = "#e5dfdb";
          context.lineWidth = 1;
          context.stroke();

          context.beginPath();
          context.arc(column.x + 37, y + 39, 20, 0, Math.PI * 2);
          context.fillStyle = "#f2e9e4";
          context.fill();
          context.fillStyle = "#6b2733";
          context.font = "700 17px Segoe UI, Arial, sans-serif";
          context.textAlign = "center";
          context.fillText(String(index + 1), column.x + 37, y + 45);
          context.textAlign = "left";
          context.fillStyle = "#211d1e";
          context.font = "700 19px Segoe UI, Arial, sans-serif";
          context.fillText(row.name, column.x + 72, y + 36, 410);
          context.fillStyle = "#6b6262";
          context.font = "14px Segoe UI, Arial, sans-serif";
          context.fillText(
            `Suma ${column.type === "manifest" ? "A" : "B"}: ${row[column.type === "manifest" ? "rawManifest" : "rawLatent"]}`,
            column.x + 72,
            y + 59,
            400,
          );
          context.textAlign = "right";
          context.fillStyle = "#6b2733";
          context.font = "700 24px Segoe UI, Arial, sans-serif";
          context.fillText(String(row[column.type]), column.x + 624, y + 47);
          context.textAlign = "left";
        });
      }

      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob((result) => {
          if (result) resolve(result);
          else reject(new Error("No se pudo generar la imagen PNG."));
        }, "image/png");
      });
      return blob;
  }

  function downloadBlob(blob, fileName = getResultFileName()) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function downloadResultsImage() {
    const button = document.querySelector("#download-image-button");
    button.disabled = true;
    exportStatus.hidden = true;
    try {
      const blob = await createResultsImage();
      downloadBlob(blob);
      exportStatus.textContent = "Imagen PNG descargada. Revísala en la carpeta de descargas del navegador.";
      exportStatus.hidden = false;
    } catch (error) {
      exportStatus.textContent = `No se pudo descargar la imagen: ${error.message}`;
      exportStatus.hidden = false;
    } finally {
      button.disabled = false;
    }
  }

  async function shareResultsImage() {
    shareImageButton.disabled = true;
    exportStatus.hidden = true;
    try {
      const blob = await createResultsImage();
      const file = new File([blob], getResultFileName(), {
        type: "image/png",
      });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: "Resultados del test de dones",
          text: document.querySelector("#results-greeting").textContent,
        });
        exportStatus.textContent = "Imagen compartida.";
      } else if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
        await navigator.clipboard.write([
          new ClipboardItem({ "image/png": blob }),
        ]);
        exportStatus.textContent = "Imagen copiada. Ya puedes pegarla donde quieras compartirla.";
      } else {
        downloadBlob(blob);
        exportStatus.textContent =
          "Este navegador no permite compartir la imagen directamente. Se descargó para que puedas adjuntarla.";
      }
      exportStatus.hidden = false;
    } catch (error) {
      if (error.name !== "AbortError") {
        exportStatus.textContent = `No se pudo compartir la imagen: ${error.message}`;
        exportStatus.hidden = false;
      }
    } finally {
      shareImageButton.disabled = false;
    }
  }

  identityForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const formData = new FormData(identityForm);
    identity = {
      firstName: String(formData.get("firstName") || "").trim(),
      lastName: String(formData.get("lastName") || "").trim(),
    };
    if (!identity.firstName || !identity.lastName) {
      firstNameInput.setCustomValidity(identity.firstName ? "" : "Escribe tu nombre.");
      lastNameInput.setCustomValidity(identity.lastName ? "" : "Escribe tus apellidos.");
      identityForm.reportValidity();
      return;
    }
    const savedProgress = readState(getProgressKey(identity));
    if (
      savedProgress?.answers?.length &&
      !window.confirm(
        "Ya existe un progreso guardado con este nombre. ¿Deseas empezar un test nuevo y reemplazar ese progreso?",
      )
    ) {
      return;
    }
    answers.clear();
    saveProgress();
    startSurvey();
  });

  identityForm.addEventListener("input", (event) => {
    if (event.target === firstNameInput || event.target === lastNameInput) {
      event.target.setCustomValidity("");
      updateProfileActions();
    }
  });

  backButton.addEventListener("click", () => {
    if (currentSectionIndex === 0) {
      surveyPanel.hidden = true;
      introPanel.hidden = false;
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    renderSection(currentSectionIndex - 1);
  });

  nextButton.addEventListener("click", async () => {
    const currentSection = allSections[currentSectionIndex];
    if (
      currentSectionIndex === allSections.length - 1 &&
      getSectionAnswerCount(currentSection) === 0
    ) {
      if (!(await confirmDialog(observerEmptyDialog))) return;
      const firstObserver = data.observers[0];
      const firstObserverIncomplete = firstObserver.questions.some(
        (question) => !answers.has(answerKey(firstObserver, question.id)),
      );
      if (firstObserverIncomplete) {
        sectionError.textContent =
          "Completa primero todas las respuestas de la sección 7 para poder repetirlas aquí.";
        sectionError.hidden = false;
        return;
      }
      const firstObserverAnswers = new Map(
        firstObserver.questions.map((question) => [
          question.id.toLocaleLowerCase("en"),
          answers.get(answerKey(firstObserver, question.id)),
        ]),
      );
      const secondObserver = data.observers[1];
      const copiedAnswers = secondObserver.questions.map((question) => ({
        question,
        value: firstObserverAnswers.get(question.id.toLocaleLowerCase("en")),
      }));
      if (copiedAnswers.some(({ value }) => value === undefined)) {
        sectionError.textContent =
          "No se pudieron emparejar todas las preguntas de las secciones 7 y 8.";
        sectionError.hidden = false;
        return;
      }
      copiedAnswers.forEach(({ question, value }) => {
        answers.set(answerKey(secondObserver, question.id), value);
      });
      saveProgress();
      updateProgress();
      sectionCount.textContent =
        `${getSectionAnswerCount(currentSection)} de ${currentSection.questions.length} respondidas`;
    }
    if (!validateCurrentSection()) return;
    if (currentSectionIndex < allSections.length - 1) {
      renderSection(currentSectionIndex + 1);
      return;
    }
    const firstIncomplete = allSections.findIndex(
      (section) => getSectionAnswerCount(section) !== section.questions.length,
    );
    if (firstIncomplete !== -1) {
      renderSection(firstIncomplete);
      validateCurrentSection();
      return;
    }
    showResults();
  });

  homeButton.addEventListener("click", () => {
    if (introPanel.hidden) {
      firstNameInput.value = identity.firstName;
      lastNameInput.value = identity.lastName;
      surveyPanel.hidden = true;
      resultsPanel.hidden = true;
      introPanel.hidden = false;
      updateProfileActions();
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  resumeButton.addEventListener("click", () => {
    if (!loadSavedProgress({
      firstName: String(firstNameInput.value || "").trim(),
      lastName: String(lastNameInput.value || "").trim(),
    })) {
      setStorageError("No se encontró un progreso guardado para ese nombre.");
      updateProfileActions();
      return;
    }
    startSurvey();
  });
  viewResultsButton.addEventListener("click", showSavedResults);
  observerExportButtons.forEach((button, index) => {
    button.addEventListener("click", () => exportObserverWorkbook(index));
  });
  observerImportButtons.forEach((button, index) => {
    button.addEventListener("click", () => observerFileInputs[index].click());
  });
  observerFileInputs.forEach((input, index) => {
    input.addEventListener("change", async () => {
      const [file] = input.files;
      if (!file) return;
      setObserverFileStatus("");
      try {
        await importObserverWorkbook(file, index);
      } catch (error) {
        setObserverFileStatus(`No se pudo importar el archivo: ${error.message}`, true);
      } finally {
        input.value = "";
      }
    });
  });
  document
    .querySelector("#download-image-button")
    .addEventListener("click", downloadResultsImage);
  shareImageButton.addEventListener("click", shareResultsImage);
  resultCount.addEventListener("change", renderResults);
  document.querySelector("#print-button").addEventListener("click", () => {
    const wasOpen = scoreDetails.open;
    const previousTitle = document.title;
    scoreDetails.open = true;
    const restoreDetails = () => {
      scoreDetails.open = wasOpen;
      document.title = previousTitle;
      window.removeEventListener("afterprint", restoreDetails);
    };
    window.addEventListener("afterprint", restoreDetails);
    document.title = getResultFileBaseName();
    window.print();
  });
  document.querySelector("#restart-button").addEventListener("click", async () => {
    if (!(await confirmDialog(restartConfirmationDialog))) {
      return;
    }
    answers.clear();
    computedResults = [];
    resultCount.value = "5";
    sectionNavigation.replaceChildren();
    resultsPanel.hidden = true;
    surveyPanel.hidden = true;
    introPanel.hidden = false;
    try {
      localStorage.removeItem(getProgressKey());
    } catch (error) {
      setStorageError("No se pudo borrar el progreso guardado de este nombre.");
    }
    updateProfileActions();
    updateProgress();
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  restoreLegacyProgress();
  updateProfileActions();
})();
