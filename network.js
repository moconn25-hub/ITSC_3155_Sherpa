const sampleContacts = [
  { id: "maya-chen", name: "Maya Chen", role: "Student", detail: "Computer Science" },
  { id: "jordan-patel", name: "Jordan Patel", role: "Student", detail: "Data Science" },
  { id: "renee-lee", name: "Renee Lee", role: "Teacher", detail: "Software Engineering" },
  { id: "alex-morgan", name: "Alex Morgan", role: "Employer", detail: "Software Developer" },
  { id: "sam-rivera", name: "Sam Rivera", role: "Student", detail: "Cybersecurity" }
];

document.addEventListener("DOMContentLoaded", () => {
  const template = document.querySelector("#network-chat-template");
  if (!template) {
    throw new Error("The networking chat template is missing.");
  }

  document.querySelectorAll(".network-chat-mount").forEach((mount) => {
    mount.append(template.content.cloneNode(true));
    const network = mount.querySelector(".network-content");
    const chat = network.querySelector(".network-chat");
    const searchInput = chat.querySelector(".contact-search");
    const contactList = chat.querySelector(".contact-list");
    const noContacts = chat.querySelector(".contact-empty");
    const emptyConversation = chat.querySelector(".conversation-empty");
    const activeConversation = chat.querySelector(".conversation-active");
    const conversationName = chat.querySelector(".conversation-name");
    const conversationDetail = chat.querySelector(".conversation-detail");
    const thread = chat.querySelector(".chat-thread");
    const messageForm = chat.querySelector(".message-form");
    const messageInput = messageForm.querySelector("textarea");
    const attachmentInputs = Array.from(chat.querySelectorAll(".attachment-input"));
    const pendingAttachments = chat.querySelector(".pending-attachments");
    const messageStatus = chat.querySelector(".chat-status");
    const tabs = Array.from(network.querySelectorAll(".network-tab"));
    const messageView = network.querySelector('[data-network-view="messages"]');
    const postsView = network.querySelector('[data-network-view="posts"]');
    const postForm = postsView.querySelector(".post-composer");
    const postFormStatus = postsView.querySelector(".post-form-status");
    const publishButton = postsView.querySelector(".publish-post");
    const postList = postsView.querySelector(".post-list");
    const postFeedStatus = postsView.querySelector(".post-feed-status");
    const conversations = new Map();
    const drafts = new Map();
    const attachmentUrls = new Set();
    let communityPosts = [];
    let postsLoaded = false;
    let postsLoading = false;
    let isPublishingPost = false;
    let pendingFiles = [];
    let activeContact = null;

    async function readApiResponse(response) {
      let result;
      try {
        result = await response.json();
      } catch {
        throw new Error("The networking service returned an invalid response.");
      }

      if (!response.ok) {
        throw new Error(result.error || "The networking request failed.");
      }
      return result;
    }

    function formatFileSize(size) {
      if (size < 1024) return `${size} B`;
      if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
      return `${(size / (1024 * 1024)).toFixed(1)} MB`;
    }

    function renderAttachment(attachment) {
      const item = document.createElement("div");
      item.className = "message-attachment";

      if (attachment.type.startsWith("image/")) {
        const image = document.createElement("img");
        image.src = attachment.url;
        image.alt = attachment.name;
        image.loading = "lazy";
        item.append(image);
      } else if (attachment.type.startsWith("video/")) {
        const video = document.createElement("video");
        video.src = attachment.url;
        video.controls = true;
        video.preload = "metadata";
        video.setAttribute("aria-label", attachment.name);
        item.append(video);
      } else {
        const link = document.createElement("a");
        link.className = "attachment-download";
        link.href = attachment.url;
        link.download = attachment.name;
        link.textContent = `${attachment.name} · ${formatFileSize(attachment.size)}`;
        item.append(link);
      }

      return item;
    }

    function renderMessage(message) {
      const bubble = document.createElement("article");
      bubble.className = "message-bubble";

      if (message.content) {
        const content = document.createElement("p");
        content.textContent = message.content;
        bubble.append(content);
      }

      if (message.attachments.length > 0) {
        const attachments = document.createElement("div");
        attachments.className = "message-attachments";
        message.attachments.forEach((attachment) => {
          attachments.append(renderAttachment(attachment));
        });
        bubble.append(attachments);
      }

      const timestamp = document.createElement("time");
      timestamp.dateTime = message.createdAt.toISOString();
      timestamp.textContent = new Intl.DateTimeFormat(undefined, {
        hour: "numeric",
        minute: "2-digit"
      }).format(message.createdAt);
      bubble.append(timestamp);
      thread.append(bubble);
    }

    function saveDraft() {
      if (!activeContact) return;
      if (messageInput.value || pendingFiles.length > 0) {
        drafts.set(activeContact.id, {
          content: messageInput.value,
          files: [...pendingFiles]
        });
      } else {
        drafts.delete(activeContact.id);
      }
    }

    function renderPendingFiles() {
      pendingAttachments.replaceChildren();

      pendingFiles.forEach((file, index) => {
        const item = document.createElement("div");
        item.className = "pending-attachment";

        const fileName = document.createElement("span");
        fileName.textContent = `${file.name} · ${formatFileSize(file.size)}`;

        const removeButton = document.createElement("button");
        removeButton.type = "button";
        removeButton.className = "remove-attachment";
        removeButton.setAttribute("aria-label", `Remove ${file.name}`);
        removeButton.textContent = "Remove";
        removeButton.addEventListener("click", () => {
          pendingFiles.splice(index, 1);
          renderPendingFiles();
          saveDraft();
        });

        item.append(fileName, removeButton);
        pendingAttachments.append(item);
      });
    }

    function openConversation(contact) {
      saveDraft();
      activeContact = contact;
      messageInput.setCustomValidity("");
      chat.classList.add("has-active-chat");
      emptyConversation.hidden = true;
      activeConversation.hidden = false;
      conversationName.textContent = contact.name;
      conversationDetail.textContent = `${contact.role} · ${contact.detail}`;
      thread.replaceChildren();

      const messages = conversations.get(contact.id) || [];
      if (messages.length === 0) {
        const prompt = document.createElement("p");
        prompt.className = "thread-empty";
        prompt.textContent = `Start a conversation with ${contact.name}.`;
        thread.append(prompt);
      } else {
        messages.forEach(renderMessage);
      }

      const draft = drafts.get(contact.id);
      messageInput.value = draft?.content || "";
      pendingFiles = draft ? [...draft.files] : [];
      renderPendingFiles();

      contactList.querySelectorAll(".contact-option").forEach((button) => {
        button.setAttribute("aria-pressed", String(button.dataset.contactId === contact.id));
      });
      messageStatus.textContent = "";
      messageInput.focus();
    }

    function renderContacts(query = "") {
      const normalizedQuery = query.trim().toLowerCase();
      const matches = sampleContacts.filter((contact) =>
        `${contact.name} ${contact.role} ${contact.detail}`.toLowerCase().includes(normalizedQuery)
      );

      contactList.replaceChildren();
      noContacts.hidden = matches.length > 0;

      matches.forEach((contact) => {
        const button = document.createElement("button");
        button.className = "contact-option";
        button.type = "button";
        button.dataset.contactId = contact.id;
        button.setAttribute("aria-pressed", String(activeContact?.id === contact.id));

        const avatar = document.createElement("span");
        avatar.className = "contact-avatar";
        avatar.setAttribute("aria-hidden", "true");
        avatar.textContent = contact.name.split(" ").map((part) => part[0]).join("");

        const details = document.createElement("span");
        details.className = "contact-copy";
        const name = document.createElement("span");
        name.className = "contact-name";
        name.textContent = contact.name;
        const subtitle = document.createElement("span");
        subtitle.className = "contact-detail";
        subtitle.textContent = `${contact.role} · ${contact.detail}`;
        details.append(name, subtitle);
        button.append(avatar, details);
        button.addEventListener("click", () => openConversation(contact));
        contactList.append(button);
      });
    }

    function renderPost(post) {
      const article = document.createElement("article");
      article.className = "community-post";

      const author = document.createElement("div");
      author.className = "post-author";
      const avatar = document.createElement("span");
      avatar.className = "post-author-avatar";
      avatar.setAttribute("aria-hidden", "true");
      avatar.textContent = post.creator.name
        .split(/\s+/)
        .map((part) => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();

      const identity = document.createElement("div");
      identity.className = "post-author-identity";
      const name = document.createElement("strong");
      name.textContent = post.creator.name;
      const roleAndIndustry = document.createElement("span");
      const role = post.creator.role.charAt(0).toUpperCase() + post.creator.role.slice(1);
      roleAndIndustry.textContent = `${role} · ${post.creator.industry}`;
      identity.append(name, roleAndIndustry);
      author.append(avatar, identity);

      const createdAt = new Date(post.createdAt);
      if (!Number.isNaN(createdAt.getTime())) {
        const time = document.createElement("time");
        time.dateTime = createdAt.toISOString();
        time.textContent = new Intl.DateTimeFormat(undefined, {
          dateStyle: "medium",
          timeStyle: "short"
        }).format(createdAt);
        author.append(time);
      }

      const subject = document.createElement("span");
      subject.className = "post-subject-tag";
      subject.textContent = post.subject;
      const title = document.createElement("h4");
      title.textContent = post.title;
      const body = document.createElement("p");
      body.className = "community-post-body";
      body.textContent = post.body;
      article.append(author, subject, title, body);
      return article;
    }

    function renderPosts() {
      postList.replaceChildren();
      if (communityPosts.length === 0) {
        const emptyState = document.createElement("p");
        emptyState.className = "post-empty";
        emptyState.textContent = "No posts yet. Start the conversation by creating one.";
        postList.append(emptyState);
        return;
      }
      communityPosts.forEach((post) => postList.append(renderPost(post)));
    }

    async function loadPosts() {
      if (postsLoading) return;
      postsLoading = true;
      postFeedStatus.textContent = "Loading community posts...";

      try {
        const response = await fetch("/api/network/posts");
        const result = await readApiResponse(response);
        communityPosts = result.posts;
        postsLoaded = true;
        renderPosts();
        postFeedStatus.textContent = "";
      } catch (error) {
        postFeedStatus.textContent = error instanceof Error
          ? error.message
          : "We could not load community posts.";
      } finally {
        postsLoading = false;
      }
    }

    tabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        const showPosts = tab.dataset.networkTab === "posts";
        messageView.hidden = showPosts;
        postsView.hidden = !showPosts;
        tabs.forEach((item) => {
          item.setAttribute("aria-pressed", String(item === tab));
        });
        if (showPosts && !postsLoaded) {
          loadPosts();
        }
      });
    });

    postForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (isPublishingPost || postsLoading) return;

      const formData = new FormData(postForm);
      isPublishingPost = true;
      publishButton.disabled = true;
      postFormStatus.textContent = "Publishing your post...";

      try {
        const response = await fetch("/api/network/posts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            subject: formData.get("subject"),
            title: formData.get("title"),
            body: formData.get("body")
          })
        });
        const result = await readApiResponse(response);
        communityPosts = [result.post, ...communityPosts].slice(0, 100);
        postsLoaded = true;
        renderPosts();
        postForm.reset();
        postFormStatus.textContent = "Your post is published.";
      } catch (error) {
        postFormStatus.textContent = error instanceof Error
          ? error.message
          : "We could not publish your post.";
      } finally {
        isPublishingPost = false;
        publishButton.disabled = false;
      }
    });

    searchInput.addEventListener("input", () => renderContacts(searchInput.value));

    chat.querySelector(".back-to-people").addEventListener("click", () => {
      saveDraft();
      activeContact = null;
      chat.classList.remove("has-active-chat");
      activeConversation.hidden = true;
      emptyConversation.hidden = false;
      contactList.querySelectorAll(".contact-option").forEach((button) => {
        button.setAttribute("aria-pressed", "false");
      });
      searchInput.focus();
    });

    attachmentInputs.forEach((input) => {
      input.addEventListener("change", () => {
        pendingFiles.push(...Array.from(input.files));
        input.value = "";
        renderPendingFiles();
        messageInput.setCustomValidity("");
        messageStatus.textContent = "";
        saveDraft();
      });
    });

    messageForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const content = messageInput.value.trim();

      if (!activeContact) return;
      if (!content && pendingFiles.length === 0) {
        messageInput.setCustomValidity("Write a message or attach a file before sending.");
        messageInput.reportValidity();
        return;
      }

      messageInput.setCustomValidity("");
      const messages = conversations.get(activeContact.id) || [];
      const attachments = pendingFiles.map((file) => {
        const url = URL.createObjectURL(file);
        attachmentUrls.add(url);
        return { name: file.name, type: file.type, size: file.size, url };
      });
      const message = { content, attachments, createdAt: new Date() };
      messages.push(message);
      conversations.set(activeContact.id, messages);
      thread.querySelector(".thread-empty")?.remove();
      renderMessage(message);
      thread.scrollTop = thread.scrollHeight;
      messageInput.value = "";
      pendingFiles = [];
      renderPendingFiles();
      drafts.delete(activeContact.id);
      messageStatus.textContent = `Message added to your conversation with ${activeContact.name}.`;
      messageInput.focus();
    });

    messageForm.addEventListener("input", () => {
      messageInput.setCustomValidity("");
      messageStatus.textContent = "";
      saveDraft();
    });

    window.addEventListener("pagehide", () => {
      attachmentUrls.forEach((url) => URL.revokeObjectURL(url));
    }, { once: true });

    renderContacts();
  });
});
